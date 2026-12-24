import {images} from './assets.mjs';
import {activeProbe} from './perf-hooks.mjs';
import {summerSunAmount, winterAmount} from './living-motion.mjs';
import {journeySeason, drawSeasonParticles} from './seasons.mjs';
import {lightningFlashStrength, drawJourneyRain, drawWindGusts} from './weather.mjs';
import {lightningStrikeAt} from './lightning.mjs';
import {colorInfo} from './pixi-bird.mjs';
import {ART_PALETTE, ART_DEPTH_RECESSION} from './art-tokens.mjs';

const BACKGROUND_PALETTE = ART_PALETTE.stageSky;
const TINT_PALETTE = ART_PALETTE.stageTint;
const DEFAULT_LIFE_STATE = Object.freeze({ elapsed: 0, mode: 'aventura', seed: 0 });
const DEFAULT_PARTICLE_STATE = Object.freeze({ tutorial: true, elapsed: 0, mode: 'aventura', seed: 0 });

function mixColor(a, b, t) {
 const r = Math.round(parseInt(a.slice(1, 3), 16) * (1 - t) + parseInt(b.slice(1, 3), 16) * t);
 const g = Math.round(parseInt(a.slice(3, 5), 16) * (1 - t) + parseInt(b.slice(3, 5), 16) * t);
 const bl = Math.round(parseInt(a.slice(5, 7), 16) * (1 - t) + parseInt(b.slice(5, 7), 16) * t);
 return `rgb(${r},${g},${bl})`;
}

export function packRgb(r, g, b) {
 const clamp = v => Math.max(0, Math.min(255, Math.round(v * 255)));
 return (clamp(r) << 16) | (clamp(g) << 8) | clamp(b);
}

/** Draws fallback procedural forest silhouettes when no raster backdrop is ready. */
export function drawLegacyProceduralForest(g, w, h, offset, time, reduced, decoration) {
 g.visible = true;
 g.clear();
 for (let layer = 0; layer < 3; layer++) {
  const gap = 180 - layer * 25, travel = (offset * (.07 + layer * .06)) % gap;
  const a = .12 + layer * .08;
  for (let i = -1; i < w / gap + 2; i++) {
   const x = i * gap - travel + Math.sin(i * 7 + layer) * 30;
   g.beginPath()
    .moveTo(x - 18 - layer * 5, h)
    .quadraticCurveTo(x + 15, h * .5, x - 10, -20)
    .lineTo(x + 18, -20)
    .quadraticCurveTo(x + 1, h * .6, x + 35 + layer * 8, h)
    .fill({ color: layer === 2 ? '#255841' : '#527f54', alpha: a });
   for (let j = 0; j < 3; j++) {
    g.ellipse(x + (j - 1) * 65, h * (.08 + layer * .05) + Math.sin(i * 2 + j) * 55, 120, 90)
     .fill({ color: '#426e42', alpha: a });
   }
  }
 }
 if (decoration !== 'low') {
  for (let i = 0; i < 3; i++) {
   const drift = reduced ? 0 : Math.sin(time * .12 + i * 2) * w * .045;
   g.ellipse(w * (.18 + i * .34) + drift, h * (.48 + i * .1), w * .35, h * .035)
    .fill({ color: '#e6f0d9', alpha: .08 });
  }
 }
 for (let layer = 0; layer < (decoration === 'low' ? 1 : 2); layer++) {
  const spacing = layer ? 340 : 240, travel = offset * (layer ? .22 : .09);
  const a = layer ? .075 : .045;
  for (let i = -1; i <= Math.ceil(w / spacing) + 1; i++) {
   const worldIndex = i + Math.floor(travel / spacing);
   const x = i * spacing - (travel % spacing) + Math.sin(worldIndex * 8.2) * 20;
   g.beginPath()
    .moveTo(x - 14, h)
    .quadraticCurveTo(x + 7, h * .5, x - 3, -10)
    .lineTo(x + 14, -10)
    .quadraticCurveTo(x + 22, h * .6, x + 28, h)
    .fill({ color: layer ? '#244e40' : '#b8ce9c', alpha: a });
   g.ellipse(x, h * .08, 110 + layer * 20, 70).fill({ color: '#537b4a', alpha: a });
  }
 }
}

/** Draws sun glow, crepuscular light shafts, winter tint wash, and low horizon mist. */
export function drawForestLifeLayer(stage, w, h, time, distance, rain, reduced, low, storm) {
 const t = reduced ? 0 : time;
 const snow = winterAmount(distance);
 const sun = summerSunAmount(distance, rain, storm);
 if (sun > 0.05 && rain < 0.7 && storm < 0.5) {
  const sunX = w * 0.78, sunY = h * 0.14;
  const sunR = Math.min(w, h) * 0.18;
  stage.forestSunSprite.visible = true;
  stage.forestSunSprite.texture = stage.textures.radialGradient(
   'forest-sun',
   [[0, '#fffdf0'], [0.28, '#fff4b8cc'], [0.62, '#fde07e44'], [1, '#f59e0b00']],
   128,
   0
  );
  stage.forestSunSprite.position.set(sunX - sunR, sunY - sunR);
  stage.forestSunSprite.setSize(sunR * 2, sunR * 2);
  stage.forestSunSprite.alpha = Math.min(0.9, sun * 0.85);
  if (!reduced && !low) {
   stage.forestSunBeamsGfx.visible = true;
   stage.forestSunBeamsGfx.clear();
   const beamTex = stage.textures.linearGradient(
    'forest-beam',
    [[0, '#fffbeb88'], [0.4, '#fef08a33'], [1, '#fef08a00']],
    128,
    false
   );
   const dx = -w * 0.7, dy = h - sunY;
   stage.tempMatrix.set(dx / 128, dy / 128, -dy, dx, sunX, sunY);
   for (let b = 0; b < 5; b++) {
    const angle = .68 + b * .15 + Math.sin(t * .2 + b) * .018;
    const beamWidth = 32 + b * 18;
    stage.forestSunBeamsGfx.poly([
     sunX, sunY,
     sunX - Math.cos(angle) * w * 1.5 - beamWidth, sunY + Math.sin(angle) * h * 1.5,
     sunX - Math.cos(angle) * w * 1.5 + beamWidth, sunY + Math.sin(angle) * h * 1.5
    ]);
   }
   stage.forestSunBeamsGfx.fill({ texture: beamTex, matrix: stage.tempMatrix });
   stage.forestSunBeamsGfx.alpha = sun * (0.28 + 0.04 * Math.sin(t * 0.48));
  }
 }
 if (snow > 0.005) {
  stage.winterTintGfx.visible = true;
  stage.winterTintGfx.position.set(0, 0);
  stage.winterTintGfx.setSize(w, h);
  stage.winterTintGfx.tint = 0xdeefff;
  stage.winterTintGfx.alpha = snow * 0.10;
 }
 if (!low) {
  const mistTop = h * 0.70;
  const mistAlpha = Math.min(0.85, 0.35 + rain * 0.45 + (snow > 0 ? snow * 0.25 : 0));
  const shiftY = Math.sin(t * 0.22) * 3;
  stage.forestMistSprite.visible = true;
  stage.forestMistSprite.texture = stage.textures.linearGradient(
   'forest-mist',
   [[0, '#d8e9df00'], [0.45, '#d8e9df18'], [1, '#d8e9df35']],
   128,
   true
  );
  stage.forestMistSprite.position.set(0, mistTop + shiftY);
  stage.forestMistSprite.setSize(w, h - mistTop + 10);
  stage.forestMistSprite.alpha = mistAlpha;
 }
}

/** Updates seasonal parallax, storm wash, lightning bolt, wind gusts, dust motes, and home wash. */
export function drawBackdrop(stage, time, offset = 0, stageIndex = 0, home = false, reduced = false, stageMix = 1, rain = 0, storm = 0, fog = 0, wind = 0, seasonDistance = null, rainSpeed = 250, weatherMotion = null, decoration = 'high', gust = 0) {
 if (reduced) offset = 0;
 const w = stage.w, h = stage.h;
 const palette = BACKGROUND_PALETTE;
 const light = reduced || stageMix === 1
  ? palette[stageIndex]
  : mixColor(palette[Math.max(0, stageIndex - 1)], palette[stageIndex], stageMix);
 const flash = lightningFlashStrength(time, storm, reduced);
 const parallaxReady = !!images.get('parallax-spring-far') && (seasonDistance !== null || home);
 const seasonal = parallaxReady;
 stage.backdropKind = parallaxReady ? 'parallax' : 'forest';
 const winterLight = seasonDistance !== null ? winterAmount(seasonDistance) : 0;
 const forest = seasonal ? null : images.get('forest');
 const backdropAlpha = stageIndex === 2 ? 1 - .4 * stageMix : stageIndex === 3 ? .6 + .4 * stageMix : 1;

 if (!seasonal && (!forest || backdropAlpha < 1)) {
  stage.skySprite.visible = true;
  stage.skySprite.texture = stage.textures.linearGradient(`sky:${light}`, [[0, light], [.5, '#abc68d'], [1, '#355f45']], 128, true);
  stage.skySprite.position.set(0, 0);
  stage.skySprite.setSize(w, h);
  stage.skySunGlow.visible = true;
  stage.skySunGlow.texture = stage.textures.radialGradient('sky-sun', [[0, '#fff4c299'], [.5, '#fff0b52a'], [1, '#fff0b500']], 128, 0);
  const sunR = h * .8;
  stage.skySunGlow.position.set(w * .7 - sunR, h * .15 - sunR);
  stage.skySunGlow.setSize(sunR * 2, sunR * 2);
 }

 if (!forest && !seasonal) {
  drawLegacyProceduralForest(stage.legacyForestGfx, w, h, offset, time, reduced, decoration);
 }

 if (forest) {
  const scale = Math.max(w / forest.naturalWidth, h / forest.naturalHeight) * 1.08;
  const fw = forest.naturalWidth * scale;
  const fh = forest.naturalHeight * scale;
  const drift = reduced ? 0 : Math.sin(time * .035) * Math.min(24, (fw - w) / 2);
  stage.forestSprite.visible = true;
  stage.forestSprite.texture = stage.textures.entry(forest).full;
  stage.forestSprite.position.set((w - fw) / 2 + drift, (h - fh) / 2);
  stage.forestSprite.setSize(fw, fh);
  stage.forestSprite.alpha = backdropAlpha;
 }

 const seasonState = seasonDistance !== null
  ? journeySeason(seasonDistance, stage.seasonScratch)
  : (stage.seasonScratch.from = 0, stage.seasonScratch.to = 0, stage.seasonScratch.mix = 1, stage.seasonScratch);

 if (parallaxReady) {
  const probe = activeProbe;
  const at = probe ? probe.begin('render.seasonalBackdrop') : 0;
  const scroll = home ? (reduced ? 0 : time * 24) : offset;
  const fragShade = stageIndex === 2 ? 1 - .14 * stageMix : stageIndex === 3 ? .86 + .14 * stageMix : 1;
  const stormDim = 1 - storm * .26 + flash * .28;
  const skyDim = Math.max(.52, Math.min(1.12, stormDim * (1 - (1 - fragShade) * .45) * (home ? 1 : ART_DEPTH_RECESSION.farDim)));
  const midDim = Math.max(.50, Math.min(1.08, stormDim * fragShade * (home ? 1 : ART_DEPTH_RECESSION.midDim)));
  const nearDim = Math.max(.55, Math.min(1.1, (1 - storm * .20 + flash * .22) * (0.94 + fragShade * 0.06) * (home ? 1 : ART_DEPTH_RECESSION.floorDim)));
  const coolB = storm * .08 + flash * .12 + winterLight * .05;
  const warmR = (stageIndex === 3 ? .04 * stageMix : 0) * (1 - storm);
  const farTint = packRgb(skyDim * (1 - storm * .06 + warmR), skyDim * (1 - storm * .02), skyDim + coolB * .5);
  const midTint = packRgb(midDim * (1 - storm * .08 + warmR * .6), midDim * (1 - storm * .02), midDim + coolB);
  const floorTint = packRgb(nearDim * (1 - storm * .06), nearDim, nearDim + coolB * .8);
  stage.parallaxLayer.drawParallax(seasonState, scroll, w, h, { farTint, midTint, floorTint });
  if (probe) probe.end('render.seasonalBackdrop', at);
 }

 if (!seasonal && !forest) {
  const g = stage.legacyStageGfx;
  g.visible = true;
  const tintColor = stageMix === 1
   ? TINT_PALETTE[stageIndex]
   : mixColor(TINT_PALETTE[Math.max(0, stageIndex - 1)], TINT_PALETTE[stageIndex], stageMix);
  g.position.set(0, 0);
  g.setSize(w, h);
  g.tint = colorInfo(tintColor).rgb;
  g.alpha = 0.10;
 }

 drawForestLifeLayer(stage, w, h, time, seasonDistance ?? DEFAULT_LIFE_STATE, rain, reduced, decoration === 'low', storm);

 if (seasonal) {
  drawSeasonParticles(stage.seasonSink, images.get('season-particles'), w, h, time, seasonDistance ?? DEFAULT_PARTICLE_STATE, reduced, decoration === 'low', wind, weatherMotion);
 }

 if (fog > .002) {
  stage.fogSprite.visible = true;
  stage.fogSprite.texture = stage.textures.linearGradient('weather-fog', [[0, '#d8eee700'], [.55, '#d8eee738'], [1, '#d8eee789']], 128, true);
  stage.fogSprite.position.set(0, h * .25);
  stage.fogSprite.setSize(w, h * .75);
  stage.fogSprite.alpha = fog;
 }

 if (rain > 0 && w > 0 && h > 0) {
  stage.bgRainWashSprite.visible = true;
  stage.bgRainWashSprite.texture = stage.textures.linearGradient('weather-rain', [[0, '#324f61'], [.62, '#6d8790'], [1, '#92aaa8']], 128, true);
  stage.bgRainWashSprite.position.set(0, 0);
  stage.bgRainWashSprite.setSize(w, h);
  stage.bgRainWashSprite.alpha = Math.max(0, Math.min(1, rain * (.18 + storm * .16)));
  if (!reduced) {
   drawJourneyRain(stage.rainSink, w, h, time, rain, reduced, decoration === 'low', storm, wind, rainSpeed, weatherMotion);
  }
 }

 if (flash > 0) {
  stage.lightningBgGfx.visible = true;
  stage.lightningBgGfx.position.set(0, 0);
  stage.lightningBgGfx.setSize(w, h);
  stage.lightningBgGfx.tint = 0xe2efff;
  stage.lightningBgGfx.alpha = Math.min(0.85, flash * 0.78);
  if (!reduced && flash > 0.25) {
   const strike = lightningStrikeAt(time);
   const bolt = stage.textures.lightningBolt(strike.index, w, h);
   stage.lightningBoltSprite.visible = true;
   stage.lightningBoltSprite.texture = bolt.texture;
   stage.lightningBoltSprite.position.set(bolt.x, 0);
   stage.lightningBoltSprite.setSize(bolt.bw, bolt.bh);
   stage.lightningBoltSprite.alpha = Math.min(1, flash * 1.1);
  }
 }

 drawWindGusts(stage.rainSink, w, h, time, wind, decoration === 'low', reduced, weatherMotion, gust);

 const summerW = (seasonState.from === 1 ? 1 - seasonState.mix : 0) + (seasonState.to === 1 ? seasonState.mix : 0);
 const dustAlpha = (1 - rain) * (1 - winterLight);
 const dustCount = winterLight >= .999 ? 0 : (decoration === 'low' ? 8 : 23 + Math.round(summerW * 12));
 if (dustAlpha > 0.004 && dustCount > 0) {
  const dustTex = stage.textures.dustTexture();
  stage.dustLayer.begin(dustTex);
  for (let i = 0; i < dustCount; i++) {
   const isSummerMote = i >= 23;
   const x = ((i * 137.7 + (reduced ? 0 : Math.sin(time * (isSummerMote ? .28 : .19) + i) * 26 + (isSummerMote ? -time * 14 : 0))) % w + w) % w;
   const y = (i * 93.4 + (reduced ? 0 : time * (isSummerMote ? 7 : 3))) % (h * .9);
   const scale = isSummerMote ? .68 : .5;
   const tint = isSummerMote ? 0xffe485 : 0xffffff;
   stage.dustLayer.emit(dustTex, x - 3, y - 3, scale, scale, 0, dustAlpha * (isSummerMote ? .85 : 1), tint, 0, 0);
  }
 }

 if (home) {
  stage.homeWashContainer.visible = true;
  stage.homeDesktopWash.visible = true;
  stage.homeDesktopWash.texture = stage.textures.linearGradient(
   'home-wash',
   [[0, '#f1f2daee'], [.35, '#f0f1d9c8'], [.62, '#eef0d666'], [.82, '#e9eed020'], [1, '#e7edcb00']],
   128,
   false
  );
  stage.homeDesktopWash.position.set(0, 0);
  stage.homeDesktopWash.setSize(w * .78, h);
  stage.homeMobileWashRect.visible = false;
  stage.homeMobileWashGrad.visible = false;
 }
}
