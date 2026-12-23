import {BitmapText, Color, Container, Graphics, RenderTexture, Sprite, unpremultiplyAlpha} from './vendor/pixi/pixi-8.6.6.mjs';
import {GLYPHS} from './pixi-glyphs.mjs';
import {images} from './assets.mjs';
import {FOREST_ART} from './forest-art-data.mjs';
import {SPRITES} from './sprite-data.mjs';
import {WINTER_CAP_ART} from './winter-cap-data.mjs';
import {actionSheets, ACTION_SHEET_DEFS} from './action-sheets.mjs';
import {parrotAction, ACTION_TIMINGS} from './action-states.mjs';
import {playerFlightPlacement} from './actor-placement.mjs';
import {birdAnimation} from './animation.mjs';
import {impactPose} from './motion.mjs';
import {winterBreathSettings} from './winter-vfx.mjs';
import {birdFoot} from './render.mjs';

const TAU = Math.PI * 2;
const colorScratch = new Color();
const colorInfoCache = new Map();

/** Converts hex/CSS color strings to cached numeric RGB + alpha. */
export function colorInfo(value) {
 if (typeof value === 'number') return { rgb: value, alpha: 1 };
 let cached = colorInfoCache.get(value);
 if (!cached) {
  colorScratch.setValue(value);
  cached = { rgb: colorScratch.toNumber(), alpha: colorScratch.alpha };
  colorInfoCache.set(value, cached);
 }
 return cached;
}

export function measureGlyphWidth(value, scale) {
 let width = 0;
 for (const ch of String(value)) width += (GLYPHS[ch] ?? GLYPHS['?'])[2] * scale;
 return width;
}

function normalizeGlyphText(value) {
 let text = '';
 for (const ch of String(value)) text += ch in GLYPHS ? ch : '?';
 return text;
}

export function updateBitmapTextNode(bt, text, fontFamily, fontSize, colorHex) {
 const fill = typeof colorHex === 'number' ? colorHex : colorInfo(colorHex).rgb;
 if (bt.text !== text) bt.text = text;
 if (bt.style.fontFamily !== fontFamily) bt.style.fontFamily = fontFamily;
 if (bt.style.fontSize !== fontSize) bt.style.fontSize = fontSize;
 if (bt.style.fill !== fill) bt.style.fill = fill;
}

/** Positions an outlined bitmap text pair using shared ChauaNunito metrics. */
export function positionTextPair(pair, rawText, x, y, fontSize, fillColor, strokeColor = null, align = 'center', baseline = 'middle', alpha = 1) {
 const scale = fontSize / 48;
 const text = normalizeGlyphText(rawText);
 const width = measureGlyphWidth(text, scale);
 const left = x - (align === 'center' ? width / 2 : align === 'right' || align === 'end' ? width : 0);
 const baselineY = y + (baseline === 'middle' ? 16 * scale : 0);
 const fillTint = colorInfo(fillColor);
 pair.container.alpha = alpha;
 pair.container.position.set(left, baselineY);
 pair.container.scale.set(1, 1);
 if (strokeColor) {
  const strokeTint = colorInfo(strokeColor);
  pair.stroke.visible = true;
  updateBitmapTextNode(pair.stroke, text, 'ChauaNunitoOutline', fontSize, strokeTint.rgb);
  pair.stroke.alpha = strokeTint.alpha;
 } else {
  pair.stroke.visible = false;
 }
 updateBitmapTextNode(pair.fill, text, 'ChauaNunito', fontSize, fillTint.rgb);
 pair.fill.alpha = fillTint.alpha;
}

/** Creates a dual fill+stroke bitmap text node pair. */
export function createTextPair(fontSize = 18) {
 const container = new Container();
 const stroke = new BitmapText({ text: '', style: { fontFamily: 'ChauaNunitoOutline', fontSize, fill: 0x000000 } });
 const fill = new BitmapText({ text: '', style: { fontFamily: 'ChauaNunito', fontSize, fill: 0xffffff } });
 container.addChild(stroke, fill);
 return { container, stroke, fill };
}

/** Creates a base/blend crossfade sprite container pair for actors. */
export function createActorPair(parent = null) {
 const container = new Container();
 const base = new Sprite();
 const blend = new Sprite();
 blend.visible = false;
 container.addChild(base, blend);
 if (parent) parent.addChild(container);
 return { container, base, blend };
}

/** Renders a crossfading pair of frames from an atlas onto an actor sprite pair. */
export function drawActorFrames(stage, pair, atlas, rectA, rectB, blend, destX, destY, destW, destH) {
 const useTwo = blend > 0.001 && blend < 0.999 && rectB;
 const primaryRect = (!useTwo && blend >= 0.5 && rectB) ? rectB : rectA;
 pair.base.texture = stage.textures.frame(atlas, primaryRect[0], primaryRect[1], primaryRect[2], primaryRect[3]);
 pair.base.position.set(destX, destY);
 pair.base.setSize(destW, destH);
 pair.base.alpha = 1;
 pair.base.tint = 0xffffff;
 if (useTwo) {
  pair.blend.visible = true;
  pair.blend.texture = stage.textures.frame(atlas, rectB[0], rectB[1], rectB[2], rectB[3]);
  pair.blend.position.set(destX, destY);
  pair.blend.setSize(destW, destH);
  pair.blend.alpha = blend;
  pair.blend.tint = 0xffffff;
 } else {
  pair.blend.visible = false;
 }
}

/** Emits layered cold-breath puffs into the stage's breath particle pool. */
export function emitStageBreath(stage, x, y, snow, time, period = 2.4, duration = 0.45, dirX = 1, speedX = 18, liftY = -8, puffs = 3, sizeMultiplier = 1) {
 if (snow <= 0.05 || !Number.isFinite(time) || !Number.isFinite(period) || period <= 0) return;
 const cycle = ((time / period) % 1 + 1) % 1;
 if (cycle >= duration) return;
 const phase = cycle / duration;
 const alphaBase = Math.sin(phase * Math.PI) * 0.85 * snow;
 const breathImg = images.get('clay-breath');
 if (!breathImg) return;
 for (let i = 0; i < Math.min(3, Math.max(1, puffs)); i++) {
  const delay = i * 0.15;
  if (phase < delay) continue;
  const p = (phase - delay) / (1 - delay);
  const frame = Math.min(3, Math.floor(p * 4));
  const scale = (0.16 + p * 0.22) * (1 - i * 0.15) * sizeMultiplier;
  const dw = 128 * scale;
  const dh = 128 * scale;
  const px = x + dirX * p * (speedX + i * 5);
  const py = y + p * (liftY - i * 2);
  const pa = Math.max(0, Math.min(1, alphaBase * (1 - p * 0.35) * (1 - i * 0.2)));
  const tex = stage.textures.frame(breathImg, frame * 128, 0, 128, 128);
  const signX = dirX < 0 ? -1 : 1;
  stage.breathLayer.emit(tex, px, py, signX * (dw / 128), dh / 128, 0, pa, 0xffffff, 0.35, 0.5);
 }
}

export function drawSpiralEye(g, ex, ey, r, t) {
 g.circle(ex, ey, r).fill('#ffffff').stroke({ color: '#18311a', width: Math.max(.7, r * .2) });
 g.beginPath();
 const spin = t * 11, maxA = 3.2 * Math.PI;
 for (let a = 0; a <= maxA; a += 0.16) {
  const rad = (a / maxA) * (r * 0.82);
  const px = ex + Math.cos(a + spin) * rad, py = ey + Math.sin(a + spin) * rad;
  if (a === 0) g.moveTo(px, py); else g.lineTo(px, py);
 }
 g.stroke({ color: '#152b17', width: Math.max(.65, r * .22) });
}

const starPointsScratch = [];

export function drawOrbitingStars(g, hx, hy, size, t) {
 const rx = size * 0.32, ry = size * 0.12;
 const cx0 = hx, cy0 = hy - 6, rot = -0.14;
 const cr = Math.cos(rot), sr = Math.sin(rot);
 for (let i = 0; i < 3; i++) {
  const phase = t * 5.5 + (i * TAU) / 3;
  const lx = Math.cos(phase) * rx, ly = Math.sin(phase) * ry;
  const sx = cx0 + lx * cr - ly * sr;
  const sy = cy0 + lx * sr + ly * cr;
  const depth = Math.sin(phase);
  const s = (0.85 + depth * 0.3) * (size / 100);
  const starRot = t * 3.5 + i;
  starPointsScratch.length = 0;
  for (let j = 0; j < 10; j++) {
   const rad = (j % 2 === 0 ? 10 : 4.6) * s;
   const a = (j * Math.PI) / 5 - Math.PI / 2 + starRot;
   starPointsScratch.push(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
  }
  g.poly(starPointsScratch).fill(depth < -0.2 ? '#e5be00' : '#ffe44d').stroke({ color: '#8c6600', width: 1.5 });
 }
}

export function drawSweatDrops(g, hx, hy, size, t, stationary = false) {
 const drops = stationary ? 1 : 2;
 for (let i = 0; i < drops; i++) {
  const dropPhase = stationary ? .35 : (t * 2.6 + i * 0.5) % 1;
  const dx = hx - dropPhase * 36, dy = hy - 4 + dropPhase * 20;
  const alpha = stationary ? .75 : Math.max(0, Math.sin(dropPhase * Math.PI));
  const r = (size * 0.052) * (1 - dropPhase * 0.25);
  g.save();
  g.translateTransform(dx, dy);
  g.rotateTransform(-0.35);
  g.beginPath().arc(0, 0, r, 0, Math.PI).lineTo(0, -r * 2.0).closePath()
   .fill({ color: '#5ac9ff', alpha })
   .stroke({ color: '#1e6ea8', alpha, width: 1.3 });
  g.circle(-r * 0.3, -r * 0.2, r * 0.35).fill({ color: '#ffffff', alpha });
  g.restore();
 }
}

/** Draws the player or portrait parrot layer with reactions, eye blink, and weather coating. */
export function drawBirdLayer(stage, props, pair, holder, blinkHolder, blinkEye, blinkMask, fxGfx, sparkle1, sparkle2, notePair, winterDisplayStage, forHome = false) {
 const {
  x, y, scale = 1, angle = 0, time = 0, reduced = false, reaction = 0,
  defeated = false, impactProgress = 0, turbo = false, pepperFade = 0, stamina = 1,
  perched = false, surprise = false, won = false, landing = null,
  snow = 0, low = false
 } = props;
 if (!images.has('chaua-atlas')) { holder.visible = false; return; }
 holder.visible = true;
 if (!forHome) {
  fxGfx.visible = false;
  sparkle1.visible = false;
  sparkle2.visible = false;
  notePair.container.visible = false;
 }
 blinkHolder.visible = false;

 const clip = birdAnimation({
  wing: props.wing, time, perched: perched && !surprise,
  landing, defeated: defeated || surprise, impactProgress: surprise ? 1 : impactProgress, reduced
 });
 const factor = 27.7027 * scale / SPRITES.chaua.landmarkWidth;
 const size = 125 * scale;
 let bx = x, by = y, rot = angle;
 if (defeated && !reduced) {
  const hit = impactPose(impactProgress);
  bx += hit.x; by += hit.y;
  if (impactProgress >= 1) { bx += Math.sin(time * 8) * .65 * scale; by += Math.sin(time * 11) * .55 * scale; }
  rot = angle + hit.angle + (impactProgress >= 1 ? Math.sin(time * 9) * .017 : 0);
 } else if (!perched && !surprise && !defeated && landing === null) {
  const placement = playerFlightPlacement(props, stage.birdPlacementScratch);
  bx = placement.x; by = placement.y; rot = placement.angle;
 }
 holder.position.set(bx, by);
 holder.rotation = rot;
 holder.scale.set(1, 1);
 if (!reduced && !perched && !defeated && !surprise && landing === null) {
  const impulse = Math.max(0, Math.min(1, props.flapImpulse || 0));
  const vyNorm = Math.max(-1, Math.min(1, (props.vy || 0) / 420));
  const stretchY = impulse * 0.075;
  const stretchX = Math.abs(vyNorm) * 0.035 - stretchY * 0.6;
  pair.container.scale.set(1 + stretchX, 1 + stretchY - Math.abs(vyNorm) * 0.02);
 } else {
  pair.container.scale.set(1, 1);
 }

 const action = parrotAction(props);
 if (holder === stage.birdHolder) {
  const trail = stage.pepperTrail;
  const trailFade = turbo ? 1 : pepperFade / ACTION_TIMINGS.pepperFade;
  trail.visible = trailFade > 0 && !reduced && (action?.sheet === 'parrot-flight' || action?.sheet === 'parrot-bite');
  if (trail.visible) {
   trail.texture = stage.textures.pepperTrailTexture();
   trail.position.set(-54 * scale, 13 * scale);
   trail.setSize((46 + Math.sin(time * 21) * 6) * scale * trailFade, 13 * scale);
   trail.alpha = trailFade;
  }
 }
 let drewAction = false;
 if (action) {
  const sheetImg = actionSheets.get(action.sheet);
  const def = ACTION_SHEET_DEFS[action.sheet];
  if (sheetImg && def) {
   const idx = Math.min(def.frames.length - 1, Math.max(0, Math.floor(action.frame)));
   const [sx, sy] = def.frames[idx].rect;
   drawActorFrames(stage, pair, sheetImg, [sx, sy, def.cell, def.cell], null, 0, -77 * scale, -77 * scale, 154 * scale, 154 * scale);
   drewAction = true;
  }
 }
 if (!drewAction) {
  const atlas = images.get('chaua-atlas');
  const data = SPRITES.chaua;
  if (perched && !surprise && !defeated && landing === null) {
   const f12 = data.frames[12];
   drawActorFrames(stage, pair, atlas, f12.rect, null, 0, -f12.anchor[0] * factor, -f12.anchor[1] * factor, f12.rect[2] * factor, f12.rect[3] * factor);
   const closed = clip.frame === 13 ? 1 - clip.blend : clip.next === 13 ? clip.blend : 0;
   if (closed > 0) {
    const f13 = data.frames[13];
    const openEye = f12.eye;
    blinkHolder.visible = true;
    blinkMask.visible = true;
    blinkEye.texture = stage.textures.frame(atlas, f13.rect[0], f13.rect[1], f13.rect[2], f13.rect[3]);
    blinkEye.position.set(-f13.anchor[0] * factor, -f13.anchor[1] * factor);
    blinkEye.setSize(f13.rect[2] * factor, f13.rect[3] * factor);
    blinkEye.alpha = closed;
    blinkMask.clear()
     .ellipse((openEye[0] - 192) * factor, (openEye[1] - 192) * factor, 21 * factor, 25 * factor)
     .fill(0xffffff);
   }
  } else {
   const fA = data.frames[clip.frame];
   const fB = data.frames[clip.next];
   drawActorFrames(
    stage, pair, atlas, fA.rect, fB.rect, clip.blend,
    -fA.anchor[0] * factor, -fA.anchor[1] * factor,
    fA.rect[2] * factor, fA.rect[3] * factor
   );
  }
 }

 if (forHome) return;

 let ex, ey;
 if (drewAction) {
  ex = 24 * scale;
  ey = -14 * scale;
 } else {
  const fa = SPRITES.chaua.frames[clip.frame].eye, fb = SPRITES.chaua.frames[clip.next].eye;
  ex = (fa[0] + (fb[0] - fa[0]) * clip.blend - 192) * factor;
  ey = (fa[1] + (fb[1] - fa[1]) * clip.blend - 192) * factor;
 }

 if (defeated || surprise) {
  if (!drewAction) {
   fxGfx.visible = true;
   fxGfx.clear();
   drawSpiralEye(fxGfx, ex, ey, size * .027, reduced ? 0 : time);
   drawOrbitingStars(fxGfx, ex, ey - size * .35, size, reduced ? .2 : time);
  }
 } else if (reaction > 0) {
  if (reduced) {
   const floatY = -14;
   const nbx = size * .44, nby = -size * .08;
   notePair.container.visible = true;
   positionTextPair(notePair, '♪', nbx + 8, nby + floatY, 18, '#ffe959', '#223d16', 'center', 'middle', .85);
  } else {
   const progress = Math.max(0, Math.min(1, 1 - reaction / ACTION_TIMINGS.fruitReaction));
   const floatY = -progress * 34;
   const wobble = Math.sin(progress * 15) * 6;
   const nbx = size * .44, nby = -size * .08;
   notePair.container.visible = true;
   positionTextPair(notePair, '♪', nbx + 10 + wobble, nby - 10 + floatY, 18, '#ffe959', '#223d16', 'center', 'middle', 1);
   const sparkTex = stage.textures.miniSparkleTexture();
   sparkle1.visible = true;
   sparkle1.texture = sparkTex;
   sparkle1.anchor.set(0.5);
   sparkle1.position.set(nbx + 22 + wobble * 0.5, nby - 18 + floatY * 0.8);
   sparkle1.setSize(18, 18);
   sparkle1.rotation = time * 6;
   sparkle2.visible = true;
   sparkle2.texture = sparkTex;
   sparkle2.anchor.set(0.5);
   sparkle2.position.set(nbx - 4 - wobble * 0.4, nby - 26 + floatY * 1.1);
   sparkle2.setSize(13.5, 13.5);
   sparkle2.rotation = time * 8 + 1;
  }
 } else if (stamina < .28 && !perched) {
  fxGfx.visible = true;
  fxGfx.clear();
  drawSweatDrops(fxGfx, ex, ey, size, reduced ? .35 : time, reduced);
 }

 if (won) {
  fxGfx.visible = true;
  if (!(defeated || surprise)) fxGfx.clear();
  const count = reduced ? 1 : 2;
  for (let i = 0; i < count; i++) {
   const phase = reduced ? 0.5 : (time * 1.5 + i * 0.5) % 1;
   const hx = reduced ? 10 : Math.sin(phase * 4 + i) * 12;
   const hy = -size * .25 - phase * (reduced ? 18 : 35);
   const hs = reduced ? 0.85 : (0.7 + phase * 0.4) * Math.sin(phase * Math.PI);
   fxGfx.beginPath()
    .moveTo(hx, hy + 3 * hs)
    .bezierCurveTo(hx - 6 * hs, hy - 4 * hs, hx - 10 * hs, hy - 10 * hs, hx, hy - 16 * hs)
    .bezierCurveTo(hx + 10 * hs, hy - 10 * hs, hx + 6 * hs, hy - 4 * hs, hx, hy + 3 * hs)
    .fill('#ff5b79')
    .stroke({ color: '#a61c3a', width: 1 });
  }
 }

 if (props.weather) {
  const weatherPose = action
   ? { sheet: action.sheet === 'parrot-bite' ? 'parrot-flight' : action.sheet, frame: action.sheet === 'parrot-bite' ? 7 : action.frame, rect: [-77 * scale, -77 * scale, 154 * scale, 154 * scale] }
   : { sheet: 'chaua', frame: perched ? 12 : clip.blend < .5 ? clip.frame : clip.next, rect: [-192 * factor, -192 * factor, 384 * factor, 384 * factor] };
  stage.setActorTransform(bx, by, rot, 1, 1);
  stage.actorWeatherSink.worldMode = false;
  props.weather.actor(
   stage.actorWeatherSink,
   { id: 'chaua', pose: weatherPose, moving: (props.flapImpulse || 0) > .1 || !!action && action.frame >= 2 && action.frame <= 4, hidden: defeated || surprise }
  );
 }

 if ((props.cold ?? snow) > .18 && !perched && !defeated && !surprise && !turbo) {
  const activity = Math.min(1, Math.abs(props.vy || 0) / 950 + (props.flapImpulse || 0) * .55);
  const breath = winterBreathSettings('chaua', props.cold ?? snow, time, { low, reduced, activity });
  if (breath) {
   const cos = Math.cos(rot), sin = Math.sin(rot);
   const lx = 44 * scale, ly = 2 * scale;
   emitStageBreath(
    stage,
    bx + cos * lx - sin * ly, by + sin * lx + cos * ly,
    breath.strength, breath.time, breath.period, breath.duration,
    1, breath.speedX * scale, breath.liftY * scale, breath.puffs, breath.sizeMultiplier
   );
  }
 }
}

/** Initializes offscreen portrait nodes on the stage if not yet constructed. */
export function ensureStagePortraitNodes(stage, TreeSideViewClass) {
 if (stage.portraitRoot) return;
 stage.portraitRoot = new Container();
 stage.portraitPerch = new TreeSideViewClass();
 stage.portraitHolder = new Container();
 stage.portraitPair = createActorPair(stage.portraitHolder);
 stage.portraitBlinkHolder = new Container();
 stage.portraitBlinkEye = new Sprite();
 stage.portraitBlinkMask = new Graphics();
 stage.portraitBlinkHolder.addChild(stage.portraitBlinkEye, stage.portraitBlinkMask);
 stage.portraitBlinkHolder.mask = stage.portraitBlinkMask;
 stage.portraitFxGfx = new Graphics();
 stage.portraitNotePair = createTextPair(18);
 stage.portraitSparkle1 = new Sprite();
 stage.portraitSparkle2 = new Sprite();
 stage.portraitHolder.addChild(
  stage.portraitBlinkHolder,
  stage.portraitFxGfx,
  stage.portraitNotePair.container,
  stage.portraitSparkle1,
  stage.portraitSparkle2
 );
 stage.portraitRoot.addChild(stage.portraitPerch, stage.portraitHolder);
}

/** Extracts an offscreen WebGL bird portrait onto the DOM result canvas. */
export function renderStagePortrait(stage, targetCanvas, props, TreeSideViewClass) {
 if (!targetCanvas || stage.gpu.gl?.isContextLost()) return false;
 const width = targetCanvas.width, height = targetCanvas.height;
 if (!width || !height) return false;
 ensureStagePortraitNodes(stage, TreeSideViewClass);
 if (!stage.portraitTexture || stage.portraitTexture.width !== width || stage.portraitTexture.height !== height) {
  stage.portraitTexture?.destroy(true);
  stage.portraitTexture = RenderTexture.create({ width, height, resolution: 1, antialias: true });
 }
 stage.portraitRoot.scale.set(width / 150, height / 105);
 if (props.perched && images.has('trees-lower')) {
  const ps = props.scale ?? 1.05;
  const f = FOREST_ART.lower[3], s = (72 * ps) / (f.core[1] - f.core[0]);
  const footX = props.x + ps * 9.65 * 27.7027 / 60;
  const support = props.y + birdFoot(ps);
  stage.renderLivingSide(stage.portraitPerch, undefined, {
   x: footX - (f.perch[0] - f.anchor[0]) * s,
   y: support - 2 - (f.perch[1] - f.anchor[1]) * s,
   width: 72 * ps,
   length: 120,
   variant: 3
  });
 } else {
  stage.portraitPerch.visible = false;
 }
 drawBirdLayer(
  stage,
  props,
  stage.portraitPair,
  stage.portraitHolder,
  stage.portraitBlinkHolder,
  stage.portraitBlinkEye,
  stage.portraitBlinkMask,
  stage.portraitFxGfx,
  stage.portraitSparkle1,
  stage.portraitSparkle2,
  stage.portraitNotePair,
  WINTER_CAP_ART.stages,
  false
 );
 stage.gpu.render({
  container: stage.portraitRoot,
  target: stage.portraitTexture,
  clear: true,
  clearColor: [0, 0, 0, 0]
 });
 const { pixels } = stage.gpu.extract.pixels(stage.portraitTexture);
 unpremultiplyAlpha(pixels);
 const ctx = targetCanvas.getContext('2d');
 if (!ctx) return false;
 ctx.imageSmoothingEnabled = true;
 ctx.imageSmoothingQuality = 'high';
 const img = ctx.createImageData(width, height);
 img.data.set(pixels);
 ctx.putImageData(img, 0, 0);
 return true;
}
