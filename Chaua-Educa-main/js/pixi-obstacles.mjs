import {images} from './assets.mjs';
import {PERF_AB_VARIANT} from './perf-ab.mjs';
import {PRECOMPOSED_SNOW_ACTIVE, PRECOMPOSED_SNOW_COMPACT_STAGES, precomposedSnowStage} from './precomposed-winter.mjs';
import {WINTER_CAP_ART} from './winter-cap-data.mjs';
import {FOREST_ART} from './forest-art-data.mjs';
import {RUNTIME_ART} from './runtime-art-data.mjs';
import {TREE_WIDTH} from './forest-geometry.mjs';
import {SNAKE_SHEET_DEFS} from './asset-manifest.mjs';
import {snakePlacement, snakeA2Pose, snakeA2ArtScale, snakeA2NeedsMirror, snakeA2HeadRect, SNAKE_A2_GRID, isSnakeA2Ready, snakeA2Images} from './snake-a2.mjs';
import {surfaceSnow} from './surface-weather.mjs';
import {treeBend, winterAmount} from './living-motion.mjs';
import {TREE_CELL, TREE_CAP_Y, TREE_CORE_WIDTH, TREE_VARIANT_INDEX, TREE_SPLICES, resolveWinterCapArt, maybePrefetchFirstWinterStage, winterStageCacheMetrics} from './tree-art.mjs';
import {journeyRain, journeyWind, drawSurfaceRainImpacts} from './weather.mjs';
import {drawSnowContact, snowRevealHeight, winterBreathSettings} from './winter-vfx.mjs';

const WOOD_CRACK_SECONDS = .108;
const RUNTIME_IMAGE_KEYS = Object.freeze({
 wet: ['runtime-wet-0', 'runtime-wet-1']
});

/** Renders a living trunk/branch obstacle side with optional wet overlay and snow cap. */
export function renderStageLivingSide(stage, sideView, winterDisplayStage, { x, y, upper = false, width = TREE_WIDTH, length = 900, variant = 0, snow = 0, rain = 0, lean = 0 }) {
 sideView.hideAllParts();
 sideView.visible = true;
 if (lean) {
  sideView.setFromMatrix(stage.tempMatrix.set(1, 0, lean, 1, -lean * y, 0));
 }
 const kind = upper ? 'upper' : 'lower';
 const treeSnow = PERF_AB_VARIANT === 'snow-mask-off' ? 0 : snow;
 const precomposedLevel = PRECOMPOSED_SNOW_ACTIVE ? precomposedSnowStage(treeSnow) : 0;
 maybePrefetchFirstWinterStage();

 const fullSnow = winterDisplayStage===undefined ? treeSnow>=1-1e-6 :
  precomposedLevel>0&&winterDisplayStage===WINTER_CAP_ART.stages-1;
 const snowImg4 = fullSnow ? images.get(`trees-${kind}-snow-04`) : null;
 const image = snowImg4 || images.get(`trees-${kind}`);
 if (!image) { sideView.visible = false; return; }

 const variantIdx = ((variant % 4) + 4) % 4;
 const capArt = resolveWinterCapArt({ winterDisplayStage }, kind, precomposedLevel, variantIdx);
 const packed = capArt?.packed ?? null;
 const capImage = capArt?.image ?? null;
 const f = FOREST_ART[kind][variantIdx];
 const s = width / (f.core[1] - f.core[0]);
 const sx = f.rect[0], sy = f.rect[1], cx = f.content[0], cy = f.content[1], cw = f.content[2];
 const px = x + (cx - f.anchor[0]) * s;
 const coreLeft = x + (f.core[0] - f.anchor[0]) * s;
 const barkImg = images.get(`trees-${kind}`);
 const barkTex = stage.livingBarkTexture(barkImg, kind, variantIdx, f);
 const splice = upper ? f.spliceY : f.spliceY - 1;
 const snowyTipEnd = upper && treeSnow > 0 ? Math.max(f.endY, Math.min(512, f.endY + 30)) : f.endY;
 const join = y + (splice - f.anchor[1]) * s;
 const reach = upper ? (join - (y - length)) : ((y + length) - join);

 if (reach > 0) {
  sideView.bark.visible = true;
  sideView.bark.texture = barkTex;
  sideView.bark.width = barkTex.width;
  sideView.bark.height = (reach + .5) / s;
  sideView.bark.tilePosition.set(0, .5 / s);
  sideView.bark.scale.set(width / barkTex.width, upper ? -s : s);
  sideView.bark.position.set(coreLeft, join + (upper ? .5 : -.5));
 }

 if (capImage && packed) {
  stage._winterStageStream?.markFirstDraw(packed[0], stage.winterSceneTime);
  if (PRECOMPOSED_SNOW_COMPACT_STAGES && winterStageCacheMetrics.activeStage !== packed[0]) {
   winterStageCacheMetrics.copies++;
   winterStageCacheMetrics.predecodedHits++;
   winterStageCacheMetrics.activeStage = packed[0];
   winterStageCacheMetrics.activePage = packed[0];
   winterStageCacheMetrics.onCopy?.({ stage: packed[0], page: packed[0], compact: true, predecoded: true, warmup: false, copyMs: 0 });
  }
  sideView.cap.visible = true;
  sideView.cap.texture = stage.textures.frame(capImage, packed[1], packed[2], packed[3], packed[4]);
  sideView.cap.position.set(px, upper ? join : y - f.anchor[1] * s);
  sideView.cap.setSize(packed[3] * s, packed[4] * s);
 } else {
  if(snowImg4)stage._winterStageStream?.markFirstDraw(winterDisplayStage,stage.winterSceneTime);
  const capSrcY = upper ? sy + splice : sy + (treeSnow > 0 ? 0 : cy);
  const capSrcH = upper ? snowyTipEnd - splice : splice - (treeSnow > 0 ? 0 : cy);
  const capDestY = upper ? join : y + ((treeSnow > 0 ? 0 : cy) - f.anchor[1]) * s;
  sideView.cap.visible = true;
  sideView.cap.texture = stage.textures.frame(image, sx + cx, capSrcY, cw, capSrcH);
  sideView.cap.position.set(px, capDestY);
  sideView.cap.setSize(cw * s, capSrcH * s);
 }

 if (rain > 0) {
  const wf = RUNTIME_ART.wet.frames[`${kind}-${variantIdx}`];
  const wImg = wf ? images.get(RUNTIME_IMAGE_KEYS.wet[wf.page]) : null;
  if (wf && wImg) {
   const reqX = cx, reqY = upper ? splice : cy;
   const reqEnd = upper ? f.endY : splice;
   const x0 = Math.max(reqX, wf.offset[0]), y0 = Math.max(reqY, wf.offset[1]);
   const x1 = Math.min(reqX + cw, wf.offset[0] + wf.rect[2]), y1 = Math.min(reqEnd, wf.offset[1] + wf.rect[3]);
   if (x1 > x0 && y1 > y0) {
    const sw = x1 - x0, sh = y1 - y0;
    const py = y + (cy - f.anchor[1]) * s;
    sideView.wet.visible = true;
    sideView.wet.alpha = rain * .42;
    sideView.wet.texture = stage.textures.frame(wImg, wf.rect[0] + x0 - wf.offset[0], wf.rect[1] + y0 - wf.offset[1], sw, sh);
    sideView.wet.position.set(px + (x0 - reqX) * s, (upper ? join : py) + (y0 - reqY) * s);
    sideView.wet.setSize(sw * s, sh * s);
   }
  }
 }

 if (snow > 0 && !fullSnow && !capImage && (!PRECOMPOSED_SNOW_ACTIVE || !!packed) && PERF_AB_VARIANT !== 'snow-mask-off') {
  const overlay = images.get(`trees-${kind}-overlay-04`);
  if (overlay) {
   const destY = upper ? join : y - f.anchor[1] * s;
   const srcY = sy + (upper ? splice : 0);
   const srcH = upper ? snowyTipEnd - splice : splice;
   const top = upper ? f.spliceY : 0;
   const bottom = upper ? Math.min(512, f.endY + 30) : f.spliceY;
   const reveal = Math.round(Math.min(1, Math.max(0, snow)) * 256) / 256;
   const ry = destY + (top - (upper ? splice : 0)) * s;
   const rh = (bottom - top) * s;
   const colW = (512 * s) / 32;
   const rx = px - (cx * s);
   sideView.snowRevealGroup.visible = true;
   sideView.snowMask.visible = true;
   sideView.snowMask.position.set(rx, ry);
   sideView.snowOverlay.texture = stage.textures.frame(overlay, sx + cx, srcY, cw, srcH);
   sideView.snowOverlay.position.set(px, destY);
   sideView.snowOverlay.setSize(cw * s, srcH * s);
   const maskKey = `${colW.toFixed(2)}:${rh.toFixed(1)}:${reveal}`;
   if (sideView._snowMaskKey !== maskKey) {
    sideView._snowMaskKey = maskKey;
    sideView.snowMask.clear();
    for (let i = 0; i < 32; i++) {
     const ch = snowRevealHeight(reveal, i);
     if (ch > 0) sideView.snowMask.rect(i * colW, 0, colW, rh * ch);
    }
    sideView.snowMask.fill(0xffffff);
   }
  }
 }
}

/** Renders a variant/fragile obstacle side (moss, vine, rot, hollow) including crack & shard FX. */
export function renderStageVariantSide(stage, sideView, winterDisplayStage, { x, y, upper, kind, breakAge = undefined, snow = 0, rain = 0, visibleReach = 1000, lean = 0 }) {
 sideView.hideAllParts();
 const image = images.get('tree-variants');
 const index = TREE_VARIANT_INDEX[kind] ?? -1;
 if (!image || index < 0) { sideView.visible = false; return; }
 sideView.visible = true;
 const syFactor = upper ? -1 : 1;
 if (lean) {
  sideView.setFromMatrix(stage.tempMatrix.set(1, 0, lean * syFactor, syFactor, x, y));
 } else {
  sideView.position.set(x, y);
  sideView.scale.set(1, syFactor);
 }

 const precomposedLevel = PRECOMPOSED_SNOW_ACTIVE && !upper ? precomposedSnowStage(snow) : 0;
 if (!upper && breakAge === undefined) maybePrefetchFirstWinterStage();
 const capArt = resolveWinterCapArt({ winterDisplayStage }, 'special', precomposedLevel, index);
 const packed = capArt?.packed ?? null;
 const preparedVariant = capArt?.image ?? null;
 const sx = (index % 2) * TREE_CELL;
 const sy = Math.floor(index / 2) * TREE_CELL;
 const scale = TREE_WIDTH / TREE_CORE_WIDTH;
 const splice = TREE_SPLICES[index];
 const join = (splice - TREE_CAP_Y) * scale;
 const left = -TREE_CELL * scale / 2;
 const barkTex = stage.variantBarkTexture(image, index);

 if (breakAge === undefined || breakAge < WOOD_CRACK_SECONDS) {
  const reach = Math.max(join, Math.min(1000, Number.isFinite(visibleReach) ? visibleReach : 1000)) - join;
  if (reach > 0) {
   sideView.bark.visible = true;
   sideView.bark.texture = barkTex;
   sideView.bark.width = barkTex.width;
   sideView.bark.height = (reach + .5) / scale;
   sideView.bark.tilePosition.set(0, .5 / scale);
   sideView.bark.scale.set(TREE_WIDTH / barkTex.width, scale);
   sideView.bark.position.set(-TREE_WIDTH / 2, join - .5);
  }
  sideView.cap.visible = true;
  if (preparedVariant && packed) {
   stage._winterStageStream?.markFirstDraw(packed[0], stage.winterSceneTime);
   sideView.cap.texture = stage.textures.frame(preparedVariant, packed[1], packed[2], packed[3], packed[4]);
   sideView.cap.position.set(left, -TREE_CAP_Y * scale);
   sideView.cap.setSize(TREE_CELL * scale, splice * scale);
  } else {
   sideView.cap.texture = stage.textures.frame(image, sx, sy + TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y);
   sideView.cap.position.set(left, 0);
   sideView.cap.setSize(TREE_CELL * scale, join);
  }

  if (rain > 0 && breakAge === undefined) {
   sideView.wet.visible = true;
   sideView.wet.alpha = rain * .42;
   if (index === 0) {
    const wCap = stage.textures.wetVariant0Cap(image);
    if (wCap) {
     sideView.wet.texture = stage.textures.frame(wCap, 0, TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y);
     sideView.wet.position.set(left, 0);
     sideView.wet.setSize(TREE_CELL * scale, join);
    }
   } else {
    const wf = RUNTIME_ART.wet.frames[`variants-${index}`];
    const wImg = wf ? images.get(RUNTIME_IMAGE_KEYS.wet[wf.page]) : null;
    if (wf && wImg) {
     const x0 = Math.max(0, wf.offset[0]), y0 = Math.max(TREE_CAP_Y, wf.offset[1]);
     const x1 = Math.min(TREE_CELL, wf.offset[0] + wf.rect[2]), y1 = Math.min(splice, wf.offset[1] + wf.rect[3]);
     if (x1 > x0 && y1 > y0) {
      const sw = x1 - x0, sh = y1 - y0;
      sideView.wet.texture = stage.textures.frame(wImg, wf.rect[0] + x0 - wf.offset[0], wf.rect[1] + y0 - wf.offset[1], sw, sh);
      sideView.wet.position.set(left + x0 * scale, (y0 - TREE_CAP_Y) * scale);
      sideView.wet.setSize(sw * scale, sh * scale);
     }
    }
   }
  }

  if (breakAge !== undefined && index < 2) {
   const frame=Math.min(2,Math.floor(breakAge/WOOD_CRACK_SECONDS*3));
   const atlas=stage.textures.woodFractureSheet();
   sideView.crack.visible=true;
   sideView.crack.texture=stage.textures.frame(atlas,frame*TREE_CELL,index*TREE_CELL+TREE_CAP_Y,TREE_CELL,splice-TREE_CAP_Y);
   sideView.crack.position.set(left,0);
   sideView.crack.setSize(TREE_CELL*scale,join);
  }
 } else {
  const elapsed = breakAge - WOOD_CRACK_SECONDS;
  sideView.alpha = Math.max(0, 1 - elapsed / .24);
  sideView.shardsGroup.visible = true;
  const capTex = preparedVariant && packed
   ? stage.textures.frame(preparedVariant,packed[1],packed[2]+TREE_CAP_Y,TREE_CELL,splice-TREE_CAP_Y)
   : stage.textures.frame(image,sx,sy+TREE_CAP_Y,TREE_CELL,splice-TREE_CAP_Y);
  const edges = [-TREE_CELL * scale / 2, -19, 19, TREE_CELL * scale / 2];
  for (let i = 0; i < 3; i++) {
   const dir = i - 1;
   const l = edges[i], r = edges[i + 1], center = (l + r) / 2;
   const fall = elapsed * 100 + 700 * elapsed * elapsed;
   const shard = sideView.shards[i];
   shard.mask.visible = true;
   shard.holder.position.set(center + dir * elapsed * 115, join / 2 + (upper ? -fall : fall));
   shard.holder.rotation = dir * elapsed * 2;
   shard.holder.pivot.set(center, join / 2);
   shard.sp.texture = capTex;
   shard.sp.position.set(left, 0);
   shard.sp.setSize(TREE_CELL * scale, join);
   if (sideView._shardClipKey !== `${index}:${upper}`) {
    shard.mask.clear().poly([
     l, 0, r, 0, r + (i < 2 ? 6 : 0), join * .3, r - (i < 2 ? 4 : 0), join * .65,
     r, join, l, join, l - (i > 0 ? 4 : 0), join * .65, l + (i > 0 ? 6 : 0), join * .3
    ]).fill(0xffffff);
   }
  }
  sideView._shardClipKey = `${index}:${upper}`;

  const fg = sideView.fracture;
  fg.visible = true;
  fg.clear();
  const isRot = kind === 'rot';
  if (elapsed < 0.16) {
   const dustAlpha = (1 - elapsed / 0.16) * 0.30;
   const dustCol = isRot ? '#4a3b30' : '#8d7b68';
   for (let d = 0; d < 3; d++) {
    const dr = 6 + d * 5 + elapsed * 50;
    const dx = (-8 + d * 8) * (1 + elapsed * 1.5);
    const dy = (upper ? -1 : 1) * (28 + d * 9 + elapsed * 18);
    fg.circle(dx, dy, dr).fill({ color: dustCol, alpha: dustAlpha });
   }
  }
  const colors = isRot
   ? ['#2a180e', '#452b1a', '#6d4c33', '#3d522f', '#1f130b']
   : ['#3e2723', '#5d4037', '#8d6e63', '#a1887f', '#d7ccc8'];
  for (let i = 0; i < 15; i++) {
   const dir = (i % 2 === 0 ? 1 : -1);
   const speedX = 42 + (i * 23) % 78;
   const speedY = -28 + (i * 31) % 82;
   const sxPos = dir * speedX * elapsed - 14 + (i * 13) % 28;
   const syPos = (upper ? -1 : 1) * (speedY * elapsed + 720 * elapsed * elapsed) + 18 + (i * 17) % 52;
   const spin = dir * (4.5 + (i % 4) * 2.8) * elapsed;
   const hw = (2.2 + (i % 3) * 1.2) / 2;
   const hl = (7 + (i % 5) * 3.2) / 2;
   const c = Math.cos(spin), sn = Math.sin(spin);
   fg.poly([
    sxPos - hw * c, syPos - hw * sn,
    sxPos + hl * sn, syPos - hl * c,
    sxPos + hw * c, syPos + hw * sn,
    sxPos - hl * sn, syPos + hl * c
   ]).fill(colors[i % colors.length]);
  }
 }
}

/** Renders an upper/lower tree obstacle pair along with snow contacts, rain impacts and snakes. */
export function drawStageObstacle(stage, pairView, e, game, reduced, renderBounds, low, winterDisplayStage, animalWeather) {
 const time = game.sceneTime ?? game.elapsed;
 const variant = (e.id ?? 0) % 3;
 const x = e.x + 29;
 const wind = reduced ? 0 : (renderBounds?.wind ?? journeyWind(game, game.mode, game.tutorial));
 const rain = game.surfaceWeather?.wet ?? (renderBounds?.rain ?? journeyRain(game, game.tutorial));
 const snow = renderBounds?.snow ?? surfaceSnow(game);
 const winter = renderBounds?.winter ?? winterAmount(game);
 for (let sIdx = 0; sIdx < 2; sIdx++) {
  const upper = sIdx === 0;
  const side = upper ? 'top' : 'bottom';
  const sideView = upper ? pairView.upper : pairView.lower;
  const y = upper ? e.top : e.bottom;
  const visibleReach = Math.max(0, upper ? y - renderBounds.top : renderBounds.bottom - y);
  const broken = e.broken && e.brokenSide === side;
  if (broken && (reduced || !e.breakFx)) { sideView.visible = false; continue; }
  if (e.fragileSide === side) {
   stage.renderVariantSide(sideView, winterDisplayStage, {
    x, y, upper, kind: e.fragileKind, breakAge: broken ? e.breakFx.age : undefined, snow, rain, visibleReach
   });
   if (!broken && snow > .15) drawSnowContact(stage.snowSink, x, upper ? y + 4 : y - 2, snow, time, e.id || 0, reduced, low, upper, wind, renderBounds?.gust);
   continue;
  }
  if (broken) { sideView.visible = false; continue; }
  const hit = game.hit;
  const lean = treeBend(time, wind, e.id ?? 0, hit && e.id !== undefined && hit.id === e.id && hit.side === side ? hit.age : null, reduced);
  if (e.decorSide === side) {
   stage.renderVariantSide(sideView, winterDisplayStage, { x, y, upper, kind: e.decorKind, snow, rain, visibleReach, lean });
  } else {
   stage.renderLivingSide(sideView, winterDisplayStage, {
    x, y, upper, width: TREE_WIDTH, length: visibleReach, variant: !upper && e.variant === 'branch' ? 3 : variant, snow, rain, lean
   });
  }
  if (snow > .15) drawSnowContact(stage.snowSink, x, upper ? y + 4 : y - 2, snow, time, e.id || 0, reduced, low, upper, wind, renderBounds?.gust);
  if (rain > .03 && !reduced) drawSurfaceRainImpacts(stage.rainSink, x, upper ? y + 3 : y - 3, rain, time, e.id || 0, low, reduced);
  if (!upper && e.snake) stage.drawSnake(stage.snakePool.acquire(), e, reduced, snow, time, low, winter, animalWeather, lean);
 }
}

/** Renders an animated A2 snake actor attached to a lower obstacle trunk. */
export function drawStageSnake(stage, sp, wood, reduced, snow, time, low, cold, animalWeather, trunkLean = 0) {
 if (!isSnakeA2Ready()) {
  if (!stage._warnedSnake) { stage._warnedSnake = true; console.warn('Cobra A2 ainda não carregada.'); }
  sp.visible = false; return;
 }
 const s = wood.snake, place = snakePlacement(wood);
 const pose = snakeA2Pose(s, reduced, stage.snakePoseScratch);
 if (!pose) { sp.visible = false; return; }
 const factor = place.factor * snakeA2ArtScale(pose);
 const image = snakeA2Images.get(pose.key);
 if (!image) {
  if (!stage._warnedSnakeKey) { stage._warnedSnakeKey = true; console.warn(`Sprite A2 ausente: ${pose.key}`); }
  sp.visible = false; return;
 }
 const { cell, anchorX, anchorY } = SNAKE_A2_GRID;
 const [sx, sy] = SNAKE_SHEET_DEFS[pose.key].frames[pose.frame].rect;
 const flip = snakeA2NeedsMirror(pose);
 const leanOffset = trunkLean * (wood.bottom - place.y);
 sp.texture = stage.textures.frame(image, sx, sy, cell, cell);
 sp.position.set(place.x + leanOffset, place.y);
 sp.anchor.set(anchorX / cell, anchorY / cell);
 sp.setSize(cell * factor, cell * factor);
 sp.scale.x = (flip ? -place.facing : place.facing) * Math.abs(sp.scale.x);
 const activePhase = s.phase === 'striking' ? 1 : s.phase === 'windup' ? .70 : s.phase === 'recovering' ? .48 : (s.retreat ? .90 : 0);
 stage.setActorTransform(place.x + leanOffset, place.y, 0, place.facing, 1);
 stage.actorWeatherSink.worldMode = false;
 animalWeather?.actor(stage.actorWeatherSink, {
  id: `snake:${wood.id}`,
  pose: { sheet: `snake-${pose.key}`, frame: pose.frame, rect: [-192 * factor, -352 * factor, 384 * factor, 384 * factor], mirror: flip },
  moving: s.phase === 'striking' || !!s.retreat,
  hidden: !!s.dazed
 });
 if (cold > .18 && !s.retreat && s.phase !== 'windup' && s.phase !== 'striking' && s.phase !== 'recovering') {
  const breath = winterBreathSettings('snake', cold, time, { low, reduced, activity: activePhase, seed: wood.id || 0 });
  if (breath) {
   const head = snakeA2HeadRect(wood, reduced);
   const mouthX = Math.max(-85, Math.min(-18, head.x - place.x + 3));
   const mouthY = Math.max(-150, Math.min(-35, head.y + head.h * .58 - place.y));
   stage.emitBreath(place.x + place.facing * mouthX, place.y + mouthY, breath.strength, breath.time, breath.period, breath.duration, -1, breath.speedX, breath.liftY, breath.puffs, breath.sizeMultiplier);
  }
 }
}

/** Renders a degraded forest clearing on the floor and animates a sprouting sapling once seeded. */
export function drawStageClearing(stage, e, time, reduced, weather = undefined) {
 const w = e.width || 190;
 const cx = e.x + w * 0.5;
 const y = e.y;
 const snow = Math.min(1, Math.max(0, weather?.snow ?? 0));
 const rain = Math.min(1, Math.max(0, weather?.rain ?? 0));
 const floorY = Number.isFinite(weather?.groundY) ? Math.min(y, weather.groundY) : y;
 const soilImg = images.get('clearing-soil');
 const sapImg = images.get('sapling-growth');
 const gfx = stage.clearingPool.acquire();
 gfx.clear();

 if (soilImg) {
  // 2x2 grid (256x256): 0 dry, 1 wet, 2 dry+snow, 3 wet+snow.
  const col = rain > 0.25 ? 1 : 0;
  const row = snow > 0.18 ? 1 : 0;
  const sp = stage.clearingSoilPool.acquire();
  sp.texture = stage.textures.frame(soilImg, col * 256, row * 256, 256, 256);
  sp.anchor.set(128 / 256, 224 / 256);
  const scale = w / 220;
  sp.position.set(cx, floorY);
  sp.setSize(256 * scale, 256 * scale);
  sp.alpha = 1;
 } else {
  const baseColor = rain > 0.25 ? 0x452d1d : 0x5c3d28;
  const topColor = rain > 0.25 ? 0x6b4a30 : 0x8b6240;
  gfx.ellipse(cx, floorY - 4, w * 0.5, 22).fill({ color: baseColor, alpha: 0.92 });
  gfx.ellipse(cx, floorY - 10, w * 0.44, 15).fill({ color: topColor, alpha: 0.88 });
  gfx.rect(cx - 12, floorY - 30, 24, 20).fill({ color: 0x4f3522, alpha: 0.95 });
  gfx.ellipse(cx, floorY - 30, 12, 4).fill({ color: 0x9b7a54, alpha: 0.95 });
 }

 if (e.seeded && (e.dropTimer ?? 0) <= 0) {
  const p = Math.min(1, Math.max(0, e.sproutProgress ?? 0));
  if (sapImg) {
   // 4x1 grid (128x128), anchor [64, 118].
   const frame = p < 0.18 ? 0 : p < 0.48 ? 1 : p < 0.82 ? 2 : 3;
   const sap = stage.clearingSaplingPool.acquire();
   sap.texture = stage.textures.frame(sapImg, frame * 128, 0, 128, 128);
   sap.anchor.set(64 / 128, 118 / 128);
   const pop = reduced ? 1 : 0.9 + Math.min(1, p * 4) * 0.1;
   const size = 98 * pop;
   sap.position.set(cx + 46, floorY - 10);
   sap.setSize(size, size);
   sap.alpha = 1;
  } else {
   const ease = 1 - (1 - p) * (1 - p);
   const stemH = 12 + ease * 36;
   const topY = floorY - 30 - stemH;
   gfx.moveTo(cx, floorY - 30).lineTo(cx, topY).stroke({ color: 0x4d8c3a, width: 4 });
   gfx.ellipse(cx - 10, topY + 6, 10, 5).fill({ color: 0x76c252, alpha: 0.96 });
   gfx.ellipse(cx + 10, topY + 10, 9, 4.5).fill({ color: 0x5ca844, alpha: 0.96 });
  }
 } else if (!e.seeded) {
  // Subtle pulsing target glow hinting that a carried seed can be dropped here.
  const pulse = reduced ? 0.45 : 0.35 + Math.sin(time * 3.5) * 0.16;
  gfx.ellipse(cx, floorY - 22, w * 0.38, 13).stroke({ color: 0xffe48c, width: 2, alpha: pulse });
  if (!reduced) {
   const floatY = floorY - 102 + Math.sin(time * 4) * 4;
   gfx.circle(cx, floatY, 4.5).fill({ color: 0xffe48c, alpha: 0.85 });
  }
 }
}

