import {images} from './assets.mjs';
import {FOODS} from './foods.mjs';
import {RUNTIME_ART} from './runtime-art-data.mjs';
import {pickupPose} from './pickup-geometry.mjs';
import {measureGlyphWidth, updateBitmapTextNode} from './pixi-bird.mjs';

/** Renders fruit, pepper, feather and shield pickups into pooled stage nodes. */
export function drawStagePickup(stage, e, time, reduced, low, snow, wet) {
 const pose = pickupPose(e, time, reduced, stage.pickupPoseScratch);
 const { float, pulse, angle: pickupAngle } = pose;
 const glow = stage.pickupGlowPool.acquire();
 if (e.kind === 'fruit') {
  const food = FOODS[e.variety];
  const atlas = images.get('runtime-foods-0');
  if (!food || !atlas) {
   if (!stage._warnedFood) { stage._warnedFood = true; console.warn('Required food atlas is unavailable'); }
   glow.visible = false; return;
  }
  glow.texture = stage.textures.radialGradient('fruit-glow', [[0, '#ffffffaa'], [0.5, '#f4d87c44'], [1, '#ffffff00']], 128, 4 / 28);
  glow.position.set(e.x - 28 * pulse, e.y + (float - 28) * pulse);
  glow.setSize(56 * pulse, 56 * pulse);
  glow.alpha = 1;

  const frame = reduced ? 0 : Math.floor(Math.max(0, time) * 7 + e.id) % 4;
  const rect = RUNTIME_ART.foods.frames[food.slot][frame];
  const frost = Math.min(1, Math.max(0, snow));
  const wetness = frost > 0.005 ? 0 : Math.min(1, Math.max(0, wet));
  if (wetness <= 0.005 && frost <= 0.005) {
   const sp = stage.fruitSpritePool.acquire();
   sp.texture = stage.textures.frame(atlas, rect[0], rect[1], rect[2], rect[3]);
   sp.position.set(e.x - 30 * pulse, e.y + (float - 30) * pulse);
   sp.setSize(60 * pulse, 60 * pulse);
   sp.alpha = 1;
   sp.tint = 0xffffff;
  } else {
   const mesh = stage.wetFruitPool.acquire();
   const tex = stage.textures.entry(atlas).full;
   mesh.setFrame(tex, rect, wetness, frost);
   mesh.position.set(e.x - 30 * pulse, e.y + (float - 30) * pulse);
   mesh.scale.set(60 * pulse, 60 * pulse);
   mesh.alpha = 1;
  }

  if (!reduced && !low) {
   const sa = time * 2.5 + e.id * 1.5;
   const sp = stage.pickupSparklePool.acquire();
   sp.texture = stage.textures.miniSparkleTexture();
   sp.anchor.set(0.5);
   sp.position.set(e.x + Math.cos(sa) * 22 * pulse, e.y + (Math.sin(sa) * 16 + float) * pulse);
   sp.setSize(9 * pulse, 9 * pulse);
   sp.rotation = time * 5;
  }
 } else if (e.kind === 'pepper') {
  glow.texture = stage.textures.radialGradient('pepper-glow', [[0, '#ff5233bb'], [0.6, '#ff803355'], [1, '#ffffff00']], 128, 4 / 36);
  glow.position.set(e.x - 36 * pulse, e.y - 36 * pulse);
  glow.setSize(72 * pulse, 72 * pulse);
  glow.alpha = 1;
  const item = stage.pickupItemPool.acquire();
  item.texture = stage.textures.pepperTexture();
  item.anchor.set(0.5);
  item.position.set(e.x, e.y + float * pulse);
  item.rotation = pickupAngle;
  item.setSize(48 * pulse, 56 * pulse);
 } else {
  const gold = e.kind === 'feather';
  glow.texture = stage.textures.radialGradient(
   gold ? 'feather-glow' : 'shield-glow',
   gold ? [[0, '#ffe399dd'], [0.6, '#ffd55e66'], [1, '#ffffff00']] : [[0, '#a8f5d0dd'], [0.6, '#46e49e66'], [1, '#ffffff00']],
   128, 6 / 42
  );
  glow.position.set(e.x - 42 * pulse, e.y - 42 * pulse);
  glow.setSize(84 * pulse, 84 * pulse);
  glow.alpha = 1;
  const image = images.get(e.kind);
  if (image) {
   const targetSize = gold ? 64 : 58;
   const f = targetSize / Math.max(image.naturalWidth, image.naturalHeight);
   const item = stage.pickupItemPool.acquire();
   item.texture = stage.textures.entry(image).full;
   item.anchor.set(0.5);
   item.position.set(e.x, e.y + float * pulse);
   item.rotation = 0;
   item.setSize(image.naturalWidth * f * pulse, image.naturalHeight * f * pulse);
  }
  if (!reduced && !low) {
   const sa = time * 2.8 + e.id * 2;
   const sparkTex = stage.textures.miniSparkleTexture();
   const s1 = stage.pickupSparklePool.acquire();
   s1.texture = sparkTex; s1.anchor.set(0.5);
   s1.position.set(e.x + Math.cos(sa) * 28 * pulse, e.y + (Math.sin(sa) * 20 + float) * pulse);
   s1.setSize((gold ? 4.5 : 3.5) * 3 * pulse, (gold ? 4.5 : 3.5) * 3 * pulse);
   s1.rotation = time * 6;
   const s2 = stage.pickupSparklePool.acquire();
   s2.texture = sparkTex; s2.anchor.set(0.5);
   s2.position.set(e.x + Math.cos(sa + Math.PI) * 24 * pulse, e.y + (Math.sin(sa + Math.PI) * 18 + float) * pulse);
   s2.setSize(9 * pulse, 9 * pulse);
   s2.rotation = time * 5 + 1;
  }
  if (gold) {
   const bt = stage.pickupTextPool.acquire();
   const scale = 12 / 48;
   const tw = measureGlyphWidth('×2', scale);
   bt.position.set(e.x - (tw * pulse) / 2, e.y + (38 + 16 * scale) * pulse);
   bt.scale.set(pulse, pulse);
   updateBitmapTextNode(bt, '×2', 'ChauaNunito', 12, 0xfff4c2);
  }
 }
}
