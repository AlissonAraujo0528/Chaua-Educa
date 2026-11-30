// Dedicated native PixiJS v8 WebGL scene graph for home diorama and flight gameplay.
// Layers, particle batches, obstacle trees, pickups, actors, popups and warnings reside in
// persistent containers/pools so steady frames experience zero child additions or removals.
import {BitmapText, Color, Container, Graphics, GraphicsPath, Matrix, MeshGeometry, RenderTexture, Sprite, Texture, unpremultiplyAlpha} from './vendor/pixi/pixi-8.6.6.mjs';
import {FixedNodePool, ParticlePoolLayer, PixiTextureBank, SeasonalAtlasLayer, TreePairView, TreeSideView} from './pixi-layers.mjs';
import {GLYPHS} from './pixi-glyphs.mjs';
import {dashPath, WetFruitMesh} from './pixi-paint.mjs';
import {WIDTH, HEIGHT} from './engine.mjs';
import {images} from './assets.mjs';
import {activeProbe} from './perf-hooks.mjs';
import {PERF_AB_VARIANT} from './perf-ab.mjs';
import {PRECOMPOSED_SNOW_ACTIVE, PRECOMPOSED_SNOW_COMPACT_STAGES, precomposedSnowStage, winterCapKey, winterStageKey} from './precomposed-winter.mjs';
import {WINTER_CAP_ART} from './winter-cap-data.mjs';
import {FOREST_ART} from './forest-art-data.mjs';
import {SPRITES} from './sprite-data.mjs';
import {RUNTIME_ART} from './runtime-art-data.mjs';
import {TREE_WIDTH} from './forest-geometry.mjs';
import {FOODS} from './foods.mjs';
import {actionSheets, ACTION_SHEET_DEFS} from './action-sheets.mjs';
import {parrotAction, ACTION_TIMINGS} from './action-states.mjs';
import {playerFlightPlacement, hawkPresentation} from './actor-placement.mjs';
import {birdAnimation, hawkAnimation} from './animation.mjs';
import {snakeAttack, HAWK_ATTACKS} from './attack-patterns.mjs';
import {hawkAngle} from './collision.mjs';
import {predictedHawkY} from './animals.mjs';
import {flightWarnings} from './flight-warnings.mjs';
import {HAWK_ART} from './hawk-geometry.mjs';
import {summerSunAmount, treeBend, winterAmount} from './living-motion.mjs';
import {impactPose} from './motion.mjs';
import {pickupPose} from './pickup-geometry.mjs';
import {journeySeason, drawSeasonParticles} from './seasons.mjs';
import {SNAKE_SHEET_DEFS} from './asset-manifest.mjs';
import {snakePlacement, snakeA2Pose, snakeA2ArtScale, snakeA2NeedsMirror, snakeA2HeadRect, SNAKE_A2_GRID, isSnakeA2Ready, snakeA2Images} from './snake-a2.mjs';
import {surfaceSnow} from './surface-weather.mjs';
import {TREE_CELL, TREE_CAP_Y, TREE_CORE_WIDTH, TREE_VARIANT_INDEX, TREE_SPLICES, resolveWinterCapArt, maybePrefetchFirstWinterStage, winterStageCacheMetrics} from './tree-art.mjs';
import {advanceFlightCamera, flightViewport} from './viewport.mjs';
import {journeyRain, journeyStorm, journeyWind, journeyFog, lightningFlashStrength, drawJourneyRain, drawForegroundRain, drawSurfaceRainImpacts, drawWindGusts} from './weather.mjs';
import {lightningStrikeAt} from './lightning.mjs';
import {TreeDrips} from './weather-art.mjs';
import {WeatherMotion} from './weather-motion.mjs';
import {AnimalWeather} from './animal-weather.mjs';
import {drawSnowfall, drawSnowContact, snowRevealHeight, winterBreathSettings} from './winter-vfx.mjs';
import {birdFoot, homePerchLayout, woodContactPosition} from './render.mjs';

const TAU = Math.PI * 2;
const ROUTE_LINE_DASH = Object.freeze([4, 8]);
const HAWK_LINE_DASH = Object.freeze([6, 8]);
const BACKGROUND_PALETTE = Object.freeze(['#dbe7b5', '#dde0a1', '#e6d8a0', '#d9e9b7']);
const TINT_PALETTE = Object.freeze(['#bdcf8c', '#e4c16b', '#507b63', '#92bf74']);
const PEPPER_TRAIL_COLORS = Object.freeze(Array.from({ length: 8 }, (_, idx) => ({
 color: (255 << 16) | (Math.floor(80 + (idx + 1) * 18) << 8) | 40,
 alpha: 0.8 - (idx + 1) * 0.09
})));
const FEATHER_TRAIL_COLORS = Object.freeze(Array.from({ length: 8 }, (_, idx) => ({
 color: 0xffe16e,
 alpha: 0.8 - (idx + 1) * 0.08
})));
const RUNTIME_IMAGE_KEYS = Object.freeze({
 wet: ['runtime-wet-0', 'runtime-wet-1']
});

function mixColor(a, b, t) {
 const r = Math.round(parseInt(a.slice(1, 3), 16) * (1 - t) + parseInt(b.slice(1, 3), 16) * t);
 const g = Math.round(parseInt(a.slice(3, 5), 16) * (1 - t) + parseInt(b.slice(3, 5), 16) * t);
 const bl = Math.round(parseInt(a.slice(5, 7), 16) * (1 - t) + parseInt(b.slice(5, 7), 16) * t);
 return `rgb(${r},${g},${bl})`;
}

function measureGlyphWidth(value, scale) {
 let width = 0;
 for (const ch of String(value)) width += (GLYPHS[ch] ?? GLYPHS['?'])[2] * scale;
 return width;
}

function normalizeGlyphText(value) {
 let text = '';
 for (const ch of String(value)) text += ch in GLYPHS ? ch : '?';
 return text;
}

function updateBitmapTextNode(bt, text, fontFamily, fontSize, colorHex) {
 const fill = typeof colorHex === 'number' ? colorHex : new Color(colorHex).toNumber();
 if (bt.text !== text) bt.text = text;
 if (bt.style.fontFamily !== fontFamily) bt.style.fontFamily = fontFamily;
 if (bt.style.fontSize !== fontSize) bt.style.fontSize = fontSize;
 if (bt.style.fill !== fill) bt.style.fill = fill;
}

function positionTextPair(pair, rawText, x, y, fontSize, fillColor, strokeColor = null, align = 'center', baseline = 'middle', alpha = 1) {
 const scale = fontSize / 48;
 const text = normalizeGlyphText(rawText);
 const width = measureGlyphWidth(text, scale);
 const left = x - (align === 'center' ? width / 2 : align === 'right' || align === 'end' ? width : 0);
 const baselineY = y + (baseline === 'middle' ? 16 * scale : 0);
 const fillTint = new Color(fillColor);
 pair.container.alpha = alpha;
 pair.container.position.set(left, baselineY);
 pair.container.scale.set(1, 1);
 if (strokeColor) {
  const strokeTint = new Color(strokeColor);
  pair.stroke.visible = true;
  updateBitmapTextNode(pair.stroke, text, 'ChauaNunitoOutline', fontSize, strokeTint.toNumber());
  pair.stroke.alpha = strokeTint.alpha;
 } else {
  pair.stroke.visible = false;
 }
 updateBitmapTextNode(pair.fill, text, 'ChauaNunito', fontSize, fillTint.toNumber());
 pair.fill.alpha = fillTint.alpha;
}

function createTextPair(fontSize = 18) {
 const container = new Container();
 const stroke = new BitmapText({ text: '', style: { fontFamily: 'ChauaNunitoOutline', fontSize, fill: 0x000000 } });
 const fill = new BitmapText({ text: '', style: { fontFamily: 'ChauaNunito', fontSize, fill: 0xffffff } });
 container.addChild(stroke, fill);
 return { container, stroke, fill };
}

function createActorPair(parent = null) {
 const container = new Container();
 const base = new Sprite();
 const blend = new Sprite();
 blend.visible = false;
 container.addChild(base, blend);
 if (parent) parent.addChild(container);
 return { container, base, blend };
}

export class PixiStage {
 constructor(gpu) {
  this.gpu = gpu;
  this.textures = new PixiTextureBank(gpu);
  this.root = new Container();
  this.renderedFrames = 0;
  this.totalChildEdits = 0;
  this.lastFrameChildEdits = 0;

  this.cameraTop = 0;
  this.cameraTime = undefined;
  this.weatherMotion = new WeatherMotion();
  this.treeDrips = new TreeDrips();
  this.animalWeather = new AnimalWeather();
  this.backdropKind = null;
  this._winterStageStream = null;

  this.tempMatrix = new Matrix();
  this.birdPlacementScratch = { x: 0, y: 0, angle: 0 };
  this.hawkPresScratch = { action: null, offsetY: 0, angle: 0 };
  this.pickupPoseScratch = { float: 0, pulse: 1, angle: 0, frame: 0 };
  this.renderBoundsScratch = { top: 0, bottom: 0, winter: 0, wind: 0, rain: 0 };
  this.dripsBoundsScratch = { left: 0, right: 0, bottom: 0 };
  this.routesMap = new Map();
  this.routesLists = [];
  this.wetFruitGeometry = new MeshGeometry();
  this.portraitRoot = null;
  this.portraitTexture = null;
  this.streamSink = {
   gpu: true,
   prepareImage: (image,stage) => {
    if(image)this.gpu.texture.bind(this.textures.entry(image).full);
    if(stage===WINTER_CAP_ART.stages-1){
     for(const kind of ['lower','upper']){
      const fullSnow=images.get(`trees-${kind}-snow-04`);
      if(fullSnow)this.gpu.texture.bind(this.textures.entry(fullSnow).full);
     }
    }
   },
   releaseImage: img => { if (img) this.textures.release(img); }
  };

  this._snowEmitTarget = null;
  this._rainEmitForeground = false;
  this._waterEmitTarget = null;

  this.setupLayers();
  this.setupEmitterSinks();
 }

 setupLayers() {
  const root = this.root;
  this.skySprite = new Sprite();
  this.skySunGlow = new Sprite();
  root.addChild(this.skySprite, this.skySunGlow);

  this.seasonalLayer = new SeasonalAtlasLayer(root, this.textures);
  this.legacyForestGfx = new Graphics();
  this.forestSprite = new Sprite();
  this.legacyStageGfx = new Graphics();
  root.addChild(this.legacyForestGfx, this.forestSprite, this.legacyStageGfx);

  this.forestSunSprite = new Sprite();
  this.forestSunBeamsGfx = new Graphics();
  this.winterTintGfx = new Graphics();
  this.forestMistSprite = new Sprite();
  root.addChild(this.forestSunSprite, this.forestSunBeamsGfx, this.winterTintGfx, this.forestMistSprite);

  this.bgSnowLayer = new ParticlePoolLayer(root);
  this.seasonParticlesLayer = new ParticlePoolLayer(root);
  this.fogSprite = new Sprite();
  this.bgRainWashSprite = new Sprite();
  this.fogSprite = new Sprite();
  this.bgRainWashSprite = new Sprite();
  root.addChild(this.fogSprite, this.bgRainWashSprite);
  this.bgRainLayer = new ParticlePoolLayer(root);
  this.rainRipplesLayer = new ParticlePoolLayer(root);
  this.lightningBgGfx = new Graphics();
  this.lightningBoltSprite = new Sprite();
  root.addChild(this.lightningBgGfx, this.lightningBoltSprite);

  this.windGustContainer = new Container();
  root.addChild(this.windGustContainer);
  this.windGustPool = new FixedNodePool(this.windGustContainer, () => new Sprite(), 14);

  this.dustLayer = new ParticlePoolLayer(root);
  this.homeWashContainer = new Container();
  this.homeDesktopWash = new Sprite();
  this.homeMobileWashRect = new Graphics();
  this.homeMobileWashGrad = new Sprite();
  this.homeWashContainer.addChild(this.homeDesktopWash, this.homeMobileWashRect, this.homeMobileWashGrad);
  root.addChild(this.homeWashContainer);

  this.horizMask = new Graphics();
  this.viewMask = new Graphics();
  this.homeClipMask = new Graphics();
  root.addChild(this.horizMask, this.viewMask, this.homeClipMask);

  this.worldTreesContainer = new Container();
  this.worldTreesInner = new Container();
  this.worldTreesContainer.addChild(this.worldTreesInner);
  root.addChild(this.worldTreesContainer);

  this.treesContainer = new Container();
  this.worldTreesInner.addChild(this.treesContainer);
  this.treePairPool = new FixedNodePool(this.treesContainer, () => new TreePairView(), 14);
  this.treeSnowContactsLayer = new ParticlePoolLayer(this.worldTreesInner);
  this.treeRainImpactsLayer = new ParticlePoolLayer(this.worldTreesInner);

  this.snakesContainer = new Container();
  this.worldTreesInner.addChild(this.snakesContainer);
  this.snakePool = new FixedNodePool(this.snakesContainer, () => new Sprite(), 6);
  this.treeDripsLayer = new ParticlePoolLayer(this.worldTreesInner);

  this.worldActorsContainer = new Container();
  this.worldActorsInner = new Container();
  this.worldActorsContainer.addChild(this.worldActorsInner);
  root.addChild(this.worldActorsContainer);

  this.pepperAuraSprite = new Sprite();
  this.featherAuraSprite = new Sprite();
  this.trailsGfx = new Graphics();
  this.worldActorsInner.addChild(this.pepperAuraSprite, this.featherAuraSprite, this.trailsGfx);

  this.hawksContainer = new Container();
  this.worldActorsInner.addChild(this.hawksContainer);
  this.hawkPool = new FixedNodePool(this.hawksContainer, () => {
   const holder = new Container();
   const pair = createActorPair(holder);
   const orbitStars = new Graphics();
   holder.addChild(orbitStars);
   holder._slot = { holder, pair, orbitStars };
   return holder;
  }, 8);

  this.pickupsContainer = new Container();
  this.worldActorsInner.addChild(this.pickupsContainer);
  this.pickupGlowPool = new FixedNodePool(this.pickupsContainer, () => new Sprite(), 56);
  this.wetFruitPool = new FixedNodePool(
   this.pickupsContainer,
   () => new WetFruitMesh(this.wetFruitGeometry, Texture.EMPTY),
   48
  );
  this.pickupItemPool = new FixedNodePool(this.pickupsContainer, () => new Sprite(), 16);
  this.pickupSparklePool = new FixedNodePool(this.pickupsContainer, () => new Sprite(), 56);
  this.pickupTextPool = new FixedNodePool(
   this.pickupsContainer,
   () => new BitmapText({ text: '×2', style: { fontFamily: 'ChauaNunito', fontSize: 12, fill: 0xfff4c2 } }),
   8
  );

  this.shieldContainer = new Container();
  this.shieldAuraSprite = new Sprite();
  this.shieldSolidRing = new Sprite();
  this.shieldDashedRing = new Sprite();
  this.shieldLeaves = Array.from({ length: 8 }, () => new Sprite());
  this.shieldContainer.addChild(this.shieldAuraSprite, this.shieldSolidRing, this.shieldDashedRing, ...this.shieldLeaves);
  this.worldActorsInner.addChild(this.shieldContainer);

  this.refugeView = new TreeSideView();
  this.worldActorsInner.addChild(this.refugeView);

  this.birdHolder = new Container();
  this.birdTurboGfx = new Graphics();
  this.birdPair = createActorPair(this.birdHolder);
  this.birdBlinkHolder = new Container();
  this.birdBlinkEye = new Sprite();
  this.birdBlinkMask = new Graphics();
  this.birdBlinkHolder.addChild(this.birdBlinkEye, this.birdBlinkMask);
  this.birdBlinkHolder.mask = this.birdBlinkMask;
  this.birdFxGfx = new Graphics();
  this.birdReactionNote = createTextPair(18);
  this.birdReactionSp1 = new Sprite();
  this.birdReactionSp2 = new Sprite();
  this.birdHolder.addChild(
   this.birdTurboGfx,
   this.birdBlinkHolder,
   this.birdFxGfx,
   this.birdReactionNote.container,
   this.birdReactionSp1,
   this.birdReactionSp2
  );
  this.worldActorsInner.addChild(this.birdHolder);

  this.actorSnowLayer = new ParticlePoolLayer(this.worldActorsInner);
  this.actorWaterLayer = new ParticlePoolLayer(this.worldActorsInner);
  this.breathLayer = new ParticlePoolLayer(this.worldActorsInner);

  this.gameplaySpritesContainer = new Container();
  this.worldActorsInner.addChild(this.gameplaySpritesContainer);
  this.gameplaySpritePool = new FixedNodePool(this.gameplaySpritesContainer, () => new Sprite(), 48);
  this.gameplayPuffLayer = new ParticlePoolLayer(this.worldActorsInner);
  this.gameplayChipLayer = new ParticlePoolLayer(this.worldActorsInner);
  this.gameplaySplinterLayer = new ParticlePoolLayer(this.worldActorsInner);

  this.popupsContainer = new Container();
  this.worldActorsInner.addChild(this.popupsContainer);
  this.popupsPool = new FixedNodePool(this.popupsContainer, () => {
   const pair = createTextPair(18);
   pair.container._pair = pair;
   return pair.container;
  }, 16);

  this.fgRainLayer = new ParticlePoolLayer(root);
  this.fgSnowLayer = new ParticlePoolLayer(root);
  this.fgLightningGfx = new Graphics();
  this.fgLightningGfx.blendMode = 'screen';
  root.addChild(this.fgLightningGfx);

  this.warningsContainer = new Container();
  root.addChild(this.warningsContainer);
  this.warningsPool = new FixedNodePool(this.warningsContainer, () => {
   const container = new Container();
   const box = new Graphics();
   const title = new BitmapText({ text: '', style: { fontFamily: 'ChauaNunito', fontSize: 12, fill: 0x49372c } });
   const sub = new BitmapText({ text: '', style: { fontFamily: 'ChauaNunito', fontSize: 11, fill: 0x49372c } });
   container.addChild(box, title, sub);
   container._slot = { container, box, title, sub, _renderedKey: '' };
   return container;
  }, 8);

  this.victoryLeavesContainer = new Container();
  root.addChild(this.victoryLeavesContainer);
  this.victoryLeavesPool = new FixedNodePool(this.victoryLeavesContainer, () => new Sprite(), 32);

  this.homeForegroundContainer = new Container();
  this.homeRefugeView = new TreeSideView();
  this.homeBirdHolder = new Container();
  this.homeBirdPair = createActorPair(this.homeBirdHolder);
  this.homeBirdBlinkHolder = new Container();
  this.homeBirdBlinkEye = new Sprite();
  this.homeBirdBlinkMask = new Graphics();
  this.homeBirdBlinkHolder.addChild(this.homeBirdBlinkEye, this.homeBirdBlinkMask);
  this.homeBirdBlinkHolder.mask = this.homeBirdBlinkMask;
  this.homeBirdHolder.addChild(this.homeBirdBlinkHolder);
  this.homeLeafA = new Sprite();
  this.homeLeafB = new Sprite();
  this.homeForegroundContainer.addChild(this.homeRefugeView, this.homeBirdHolder);
  root.addChild(this.homeForegroundContainer, this.homeLeafA, this.homeLeafB);

  this.particleLayers = [
   this.bgSnowLayer, this.seasonParticlesLayer, this.bgRainLayer, this.rainRipplesLayer,
   this.dustLayer, this.treeSnowContactsLayer, this.treeRainImpactsLayer, this.treeDripsLayer,
   this.actorSnowLayer, this.actorWaterLayer, this.breathLayer, this.gameplayPuffLayer,
   this.gameplayChipLayer, this.gameplaySplinterLayer, this.fgRainLayer, this.fgSnowLayer
  ];
  this.trackedPools = [
   this.windGustPool,
   this.treePairPool,
   this.snakePool,
   this.hawkPool,
   this.pickupGlowPool,
   this.wetFruitPool,
   this.pickupItemPool,
   this.pickupSparklePool,
   this.pickupTextPool,
   this.gameplaySpritePool,
   this.popupsPool,
   this.warningsPool,
   this.victoryLeavesPool
  ];
 }

 setupEmitterSinks() {
  const stage = this;
  this.snowSink = {
   isPixiSink: true,
   emitSnowFlake(cell, x, y, size, alpha, mode) {
    const tex = stage.textures.snowCellFrame(cell);
    const layer = mode === true
     ? stage.fgSnowLayer
     : mode === 'contact'
      ? stage.treeSnowContactsLayer
      : mode === 'actor'
       ? stage.actorSnowLayer
       : stage.bgSnowLayer;
    const s = size / 16;
    layer.emit(tex, x - size * 0.5, y - size * 0.5, s, s, 0, alpha, 0xffffff, 0, 0);
   }
  };

  this.seasonSink = {
   isPixiSink: true,
   emitSnowFlake(cell, x, y, size, alpha, mode) {
    stage.snowSink.emitSnowFlake(cell, x, y, size, alpha, mode);
   },
   emitSeasonSprite(atlas, sx, sy, sw, sh, x, y, scaleX, scaleY, rotation, alpha) {
    const tex = stage.textures.frame(atlas, sx, sy, sw, sh);
    stage.seasonParticlesLayer.emit(tex, x, y, scaleX, scaleY, rotation, alpha, 0xffffff, 0.5, 0.5);
   }
  };

  this.rainSink = {
   isPixiSink: true,
   emitRainDrop(tiltStep, variant, bandRow, x, y, alpha, foreground) {
    const sheet = stage.textures.rainDropSheet(tiltStep);
    const sw = sheet.cellW * sheet.scale;
    const sh = sheet.cellH * sheet.scale;
    const tex = stage.textures.frame(sheet.texture, variant * sw, bandRow * sh, sw, sh);
    const layer = foreground ? stage.fgRainLayer : stage.bgRainLayer;
    const inv = 1 / sheet.scale;
    layer.emit(tex, x - sheet.ox, y - sheet.oy, inv, inv, 0, alpha, 0xffffff, 0, 0);
   },
   emitVfx(kind, sx, sy, sw, sh, dx, dy, dw, dh, alpha) {
    if (kind === 'ripples') {
     const sheet = stage.textures.vfxRipplesSheet();
     const tex = stage.textures.frame(sheet, sx, sy, sw, sh);
     stage.rainRipplesLayer.emit(tex, dx, dy, dw / sw, dh / sh, 0, alpha, 0xffffff, 0, 0);
    } else if (kind === 'impacts') {
     const sheet = stage.textures.vfxImpactsSheet();
     const tex = stage.textures.frame(sheet, sx, sy, sw, sh);
     stage.treeRainImpactsLayer.emit(tex, dx, dy, dw / sw, dh / sh, 0, alpha, 0xffffff, 0, 0);
    } else if (kind === 'gusts') {
     const sheet = stage.textures.vfxGustsSheet();
     const sp = stage.windGustPool.acquire();
     sp.texture = stage.textures.frame(sheet, sx, sy, sw, sh);
     sp.position.set(dx, dy);
     sp.setSize(dw, dh);
     sp.alpha = alpha;
     sp.tint = 0xffffff;
     sp.rotation = 0;
     sp.scale.set(dw / sw, dh / sh);
    }
   }
  };

  this.dripSink = {
   isPixiSink: true,
   globalAlpha: 1,
   save() { this._savedAlpha = this.globalAlpha; },
   restore() { if (this._savedAlpha !== undefined) this.globalAlpha = this._savedAlpha; },
   emitWater(im, sx, sy, sw, sh, dx, dy, dw, dh, alpha) {
    const tex = stage.textures.frame(im, sx, sy, sw, sh);
    stage.treeDripsLayer.emit(tex, dx, dy, dw / sw, dh / sh, 0, alpha, 0xffffff, 0, 0);
   }
  };

  this.actorMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  this.worldIdentityCtx = { getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; } };
  this.actorWeatherSink = {
   isPixiSink: true,
   globalAlpha: 1,
   worldMode: false,
   getTransform() { return stage.actorMatrix; },
   emitSnowFlake(cell, x, y, size, alpha) {
    stage.snowSink.emitSnowFlake(cell, x, y, size, alpha, 'actor');
   },
   emitSurfaceSnow(kind, lx, ly, param, alpha) {
    const m = stage.actorMatrix;
    const wx = m.a * lx + m.c * ly + m.e;
    const wy = m.b * lx + m.d * ly + m.f;
    const tex = stage.textures.snowCellFrame(2);
    if (kind === 'cap') {
     const w = (1.2 + param) * 2, h = .65 + param * .8;
     stage.actorSnowLayer.emit(tex, wx, wy, w / 16, h / 16, Math.atan2(m.b, m.a), alpha, 0xe8f4f8, 0.5, 0.5);
    } else {
     const size = param * 2.4;
     stage.actorSnowLayer.emit(tex, wx, wy, size / 16, size / 16, 0, alpha, 0xeef9fc, 0.5, 0.5);
    }
   },
   emitWater(im, sx, sy, sw, sh, dx, dy, dw, dh, alpha) {
    const tex = stage.textures.frame(im, sx, sy, sw, sh);
    if (this.worldMode) {
     stage.actorWaterLayer.emit(tex, dx, dy, dw / sw, dh / sh, 0, alpha, 0xffffff, 0, 0);
    } else {
     const m = stage.actorMatrix;
     const cx = dx + dw * 0.5, cy = dy + dh * 0.5;
     const wx = m.a * cx + m.c * cy + m.e;
     const wy = m.b * cx + m.d * cy + m.f;
     stage.actorWaterLayer.emit(tex, wx, wy, dw / sw, dh / sh, 0, alpha, 0xffffff, 0.5, 0.5);
    }
   }
  };
 }

 setActorTransform(tx, ty, rotation = 0, sx = 1, sy = 1) {
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const m = this.actorMatrix;
  m.a = c * sx; m.b = s * sx;
  m.c = -s * sy; m.d = c * sy;
  m.e = tx; m.f = ty;
 }

 sceneGraphReport() {
  return {
   retained: true,
   renderedFrames: this.renderedFrames,
   totalChildEdits: this.totalChildEdits,
   lastFrameChildEdits: this.lastFrameChildEdits
  };
 }

 onContextRestored() {
  for(const layer of this.particleLayers)layer.resetTextures();
  this.textures.invalidateBaked();
  this._winterStageStream?.restore(this.streamSink);
  this._horizMaskKey = '';
  this._viewMaskKey = '';
  this._homeClipKey = '';
 }

 warmup() {
  this.textures.snowSheet();
  this.textures.vfxRipplesSheet();
  this.textures.vfxImpactsSheet();
  this.textures.vfxGustsSheet();
  this.textures.dustTexture();
  this.textures.circleDiscTexture();
  this.textures.squareChipTexture();
  this.textures.splinterTexture();
  this.textures.miniSparkleTexture();
  this.textures.shieldRingTexture();
  this.textures.shieldDashedRingTexture();
  this.textures.pepperTexture();
  this.textures.leafTexture('#b0c16c', '#497e49', 75);
  this.textures.leafTexture('#a5b96b', '#47794b', 55);
  this.textures.leafTexture('#b8cc6d', '#79a05b', 16);
  this.textures.leafTexture('#f4c967', '#d49c47', 16);
  for (const kind of ['lower', 'upper']) {
   const img = images.get(`trees-${kind}`);
   if (img) FOREST_ART[kind].forEach((f, idx) => this.livingBarkTexture(img, kind, idx, f));
  }
  const vImg = images.get('tree-variants');
  if (vImg) {
   this.textures.wetVariant0Cap(vImg);
   for (let i = 0; i < 4; i++) this.variantBarkTexture(vImg, i);
  }
 }

 beginFrame(width, height, dpr) {
  this.w = width;
  this.h = height;
  this.dpr = dpr;
  this.root.scale.set(dpr, dpr);

  for (const pool of this.trackedPools) pool.begin();
  this.bgSnowLayer.begin();
  this.seasonParticlesLayer.begin();
  this.bgRainLayer.begin();
  this.rainRipplesLayer.begin();
  this.dustLayer.begin();
  this.treeSnowContactsLayer.begin();
  this.treeRainImpactsLayer.begin();
  this.treeDripsLayer.begin();
  this.actorSnowLayer.begin();
  this.actorWaterLayer.begin();
  this.breathLayer.begin();
  this.gameplayPuffLayer.begin();
  this.gameplayChipLayer.begin();
  this.gameplaySplinterLayer.begin();
  this.fgRainLayer.begin();
  this.fgSnowLayer.begin();

  this.skySprite.visible = false;
  this.skySunGlow.visible = false;
  this.seasonalLayer.container.visible = false;
  this.legacyForestGfx.visible = false;
  this.forestSprite.visible = false;
  this.legacyStageGfx.visible = false;
  this.forestSunSprite.visible = false;
  this.forestSunBeamsGfx.visible = false;
  this.winterTintGfx.visible = false;
  this.forestMistSprite.visible = false;
  this.fogSprite.visible = false;
  this.bgRainWashSprite.visible = false;
  this.lightningBgGfx.visible = false;
  this.lightningBoltSprite.visible = false;
  this.homeWashContainer.visible = false;
  this.worldTreesContainer.visible = false;
  this.worldActorsContainer.visible = false;
  this.pepperAuraSprite.visible = false;
  this.featherAuraSprite.visible = false;
  this.trailsGfx.visible = false;
  this.shieldContainer.visible = false;
  this.refugeView.visible = false;
  this.birdHolder.visible = false;
  this.fgLightningGfx.visible = false;
  this.homeForegroundContainer.visible = false;
  this.homeLeafA.visible = false;
  this.homeLeafB.visible = false;
 }

 finishFrame() {
  let edits = 0;
  for (const pool of this.trackedPools) {
   pool.end();
   edits += pool.frameEdits;
  }
  this.bgSnowLayer.end();
  this.seasonParticlesLayer.end();
  this.bgRainLayer.end();
  this.rainRipplesLayer.end();
  this.dustLayer.end();
  this.treeSnowContactsLayer.end();
  this.treeRainImpactsLayer.end();
  this.treeDripsLayer.end();
  this.actorSnowLayer.end();
  this.actorWaterLayer.end();
  this.breathLayer.end();
  this.gameplayPuffLayer.end();
  this.gameplayChipLayer.end();
  this.gameplaySplinterLayer.end();
  this.fgRainLayer.end();
  this.fgSnowLayer.end();

  this.lastFrameChildEdits = edits;
  this.totalChildEdits += edits;
  this.renderedFrames++;
  this.gpu.render(this.root);
 }

 livingBarkTexture(image, kind, variantIdx, f) {
  const height = 96, upper = kind === 'upper', splice = upper ? f.spliceY : f.spliceY - 1;
  return this.textures.mirroredTile(
   image,
   `living:${kind}-${variantIdx}`,
   f.rect[0] + f.core[0],
   f.rect[1] + (upper ? splice : splice - height),
   f.core[1] - f.core[0],
   height,
   !upper
  );
 }

 variantBarkTexture(image, index) {
  return this.textures.mirroredTile(
   image,
   `variant:${index}`,
   (index % 2) * TREE_CELL + (TREE_CELL - TREE_CORE_WIDTH) / 2,
   Math.floor(index / 2) * TREE_CELL + TREE_SPLICES[index] - 96,
   TREE_CORE_WIDTH,
   96,
   true
  );
 }

 drawBackground(time, offset = 0, stage = 0, home = false, reduced = false, stageMix = 1, rain = 0, storm = 0, fog = 0, wind = 0, seasonDistance = null, rainSpeed = 250, weatherMotion = null, decoration = 'high') {
  if (reduced) offset = 0;
  const w = this.w, h = this.h;
  const palette = BACKGROUND_PALETTE;
  const light = reduced || stageMix === 1
   ? palette[stage]
   : mixColor(palette[Math.max(0, stage - 1)], palette[stage], stageMix);
  const seasonal = seasonDistance !== null && images.get('season-backgrounds');
  this.backdropKind = seasonal ? 'seasonal' : 'forest';
  const winterLight = seasonDistance !== null ? winterAmount(seasonDistance) : 0;
  const forest = seasonal ? null : images.get('forest');
  const backdropAlpha = stage === 2 ? 1 - .4 * stageMix : stage === 3 ? .6 + .4 * stageMix : 1;

  if (!seasonal && (!forest || backdropAlpha < 1)) {
   this.skySprite.visible = true;
   this.skySprite.texture = this.textures.linearGradient(`sky:${light}`, [[0, light], [.5, '#abc68d'], [1, '#355f45']], 128, true);
   this.skySprite.position.set(0, 0);
   this.skySprite.setSize(w, h);
   this.skySunGlow.visible = true;
   this.skySunGlow.texture = this.textures.radialGradient('sky-sun', [[0, '#fff4c299'], [.5, '#fff0b52a'], [1, '#fff0b500']], 128, 0);
   const sunR = h * .8;
   this.skySunGlow.position.set(w * .7 - sunR, h * .15 - sunR);
   this.skySunGlow.setSize(sunR * 2, sunR * 2);
  }

  if (!forest && !seasonal) {
   this.drawLegacyProceduralForest(this.legacyForestGfx, w, h, offset, time, reduced, decoration);
  }

  if (forest) {
   const scale = Math.max(w / forest.naturalWidth, h / forest.naturalHeight) * 1.08;
   const fw = forest.naturalWidth * scale;
   const fh = forest.naturalHeight * scale;
   const drift = reduced ? 0 : Math.sin(time * .035) * Math.min(24, (fw - w) / 2);
   this.forestSprite.visible = true;
   this.forestSprite.texture = this.textures.entry(forest).full;
   this.forestSprite.position.set((w - fw) / 2 + drift, (h - fh) / 2);
   this.forestSprite.setSize(fw, fh);
   this.forestSprite.alpha = backdropAlpha;
  }

  if (seasonal) {
   const probe = activeProbe;
   const at = probe ? probe.begin('render.seasonalBackdrop') : 0;
   const state = journeySeason(seasonDistance);
   this.seasonalLayer.draw(seasonal, state, 0, 0, w, h);
   if (probe) probe.end('render.seasonalBackdrop', at);
  }

  if (!seasonal) {
   const g = this.legacyStageGfx;
   g.visible = true;
   g.clear();
   const tintColor = stageMix === 1
    ? TINT_PALETTE[stage]
    : mixColor(TINT_PALETTE[Math.max(0, stage - 1)], TINT_PALETTE[stage], stageMix);
   g.rect(0, 0, w, h).fill({ color: tintColor, alpha: 0.10 });
   const shaftAlpha = (1 - rain * .9) * (1 - winterLight * .96);
   if (shaftAlpha > 0.002) {
    const shiftX = reduced ? 0 : Math.sin(time * .22) * 18;
    const txAlpha = new Color('#ffffcb10').alpha * shaftAlpha;
    for (let i = 0; i < 3; i++) {
     g.poly([
      w * .65 + i * 95 + shiftX, 0,
      w * .65 + 45 + i * 95 + shiftX, 0,
      w * .13 + i * 110 + shiftX, h,
      w * .13 - 120 + i * 110 + shiftX, h
     ]).fill({ color: 0xffffcb, alpha: txAlpha });
    }
   }
  }

  this.drawForestLifeLayer(w, h, time, seasonDistance ?? { elapsed: 0, mode: 'aventura', seed: 0 }, rain, reduced, decoration === 'low', storm);

  if (seasonal) {
   drawSeasonParticles(this.seasonSink, images.get('season-particles'), w, h, time, seasonDistance, reduced, decoration === 'low', wind, weatherMotion);
  }

  if (fog > .002) {
   this.fogSprite.visible = true;
   this.fogSprite.texture = this.textures.linearGradient('weather-fog', [[0, '#d8eee700'], [.55, '#d8eee738'], [1, '#d8eee789']], 128, true);
   this.fogSprite.position.set(0, h * .25);
   this.fogSprite.setSize(w, h * .75);
   this.fogSprite.alpha = fog;
  }

  if (rain > 0 && w > 0 && h > 0) {
   this.bgRainWashSprite.visible = true;
   this.bgRainWashSprite.texture = this.textures.linearGradient('weather-rain', [[0, '#324f61'], [.62, '#6d8790'], [1, '#92aaa8']], 128, true);
   this.bgRainWashSprite.position.set(0, 0);
   this.bgRainWashSprite.setSize(w, h);
   this.bgRainWashSprite.alpha = Math.max(0, Math.min(1, rain * (.18 + storm * .16)));
   if (!reduced) {
    drawJourneyRain(this.rainSink, w, h, time, rain, reduced, decoration === 'low', storm, wind, rainSpeed, weatherMotion);
   }
  }

  const flash = lightningFlashStrength(time, storm, reduced);
  if (flash > 0) {
   this.lightningBgGfx.visible = true;
   this.lightningBgGfx.clear().rect(0, 0, w, h).fill({ color: '#e2efff', alpha: Math.min(0.85, flash * 0.78) });
   if (!reduced && flash > 0.25) {
    const strike = lightningStrikeAt(time);
    const bolt = this.textures.lightningBolt(strike.index, w, h);
    this.lightningBoltSprite.visible = true;
    this.lightningBoltSprite.texture = bolt.texture;
    this.lightningBoltSprite.position.set(bolt.x, 0);
    this.lightningBoltSprite.setSize(bolt.bw, bolt.bh);
    this.lightningBoltSprite.alpha = Math.min(1, flash * 1.1);
   }
  }

  drawWindGusts(this.rainSink, w, h, time, wind, decoration === 'low', reduced, weatherMotion);

  const dustAlpha = (1 - rain) * (1 - winterLight);
  const dustCount = winterLight >= .999 ? 0 : (decoration === 'low' ? 8 : 23);
  if (dustAlpha > 0.004 && dustCount > 0) {
   const dustTex = this.textures.dustTexture();
   this.dustLayer.begin(dustTex);
   for (let i = 0; i < dustCount; i++) {
    const x = ((i * 137.7 + (reduced ? 0 : Math.sin(time * .19 + i) * 22)) % w + w) % w;
    const y = (i * 93.4 + (reduced ? 0 : time * 3)) % (h * .9);
    this.dustLayer.emit(dustTex, x - 3, y - 3, 0.5, 0.5, 0, dustAlpha, 0xffffff, 0, 0);
   }
  }

  if (home) {
   this.homeWashContainer.visible = true;
   this.homeDesktopWash.visible = true;
   this.homeDesktopWash.texture = this.textures.linearGradient(
    'home-wash',
    [[0, '#f1f2da'], [.66, '#f0f1d9ef'], [1, '#e7edcb00']],
    128,
    false
   );
   this.homeDesktopWash.position.set(0, 0);
   this.homeDesktopWash.setSize(w * .7, h);
   this.homeMobileWashRect.visible = false;
   this.homeMobileWashGrad.visible = false;
  }
 }

 drawLegacyProceduralForest(g, w, h, offset, time, reduced, decoration) {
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

 drawForestLifeLayer(w, h, time, distance, rain, reduced, low, storm) {
  const t = reduced ? 0 : time;
  const snow = winterAmount(distance);
  const sun = summerSunAmount(distance, rain, storm);
  if (sun > 0.05 && rain < 0.7 && storm < 0.5) {
   const sunX = w * 0.78, sunY = h * 0.14;
   const sunR = Math.min(w, h) * 0.18;
   this.forestSunSprite.visible = true;
   this.forestSunSprite.texture = this.textures.radialGradient(
    'forest-sun',
    [[0, '#ffffff'], [0.25, '#fffbeb'], [0.55, '#fde68a66'], [1, '#f59e0b00']],
    128,
    0
   );
   this.forestSunSprite.position.set(sunX - sunR, sunY - sunR);
   this.forestSunSprite.setSize(sunR * 2, sunR * 2);
   this.forestSunSprite.alpha = Math.min(0.9, sun * 0.85);
   if (!reduced && !low) {
    this.forestSunBeamsGfx.visible = true;
    this.forestSunBeamsGfx.clear();
    const beamTex = this.textures.linearGradient(
     'forest-beam',
     [[0, '#fffbeb88'], [0.4, '#fef08a33'], [1, '#fef08a00']],
     128,
     false
    );
    const dx = -w * 0.7, dy = h - sunY;
    this.tempMatrix.set(dx / 128, dy / 128, -dy, dx, sunX, sunY);
    for (let b = 0; b < 5; b++) {
     const angle = .68 + b * .15 + Math.sin(t * .2 + b) * .018;
     const beamWidth = 32 + b * 18;
     this.forestSunBeamsGfx.poly([
      sunX, sunY,
      sunX - Math.cos(angle) * w * 1.5 - beamWidth, sunY + Math.sin(angle) * h * 1.5,
      sunX - Math.cos(angle) * w * 1.5 + beamWidth, sunY + Math.sin(angle) * h * 1.5
     ]);
    }
    this.forestSunBeamsGfx.fill({ texture: beamTex, matrix: this.tempMatrix });
    this.forestSunBeamsGfx.alpha = sun * (0.13 + 0.025 * Math.sin(t * 0.48));
   }
  }
  if (snow > 0.005) {
   this.winterTintGfx.visible = true;
   this.winterTintGfx.clear().rect(0, 0, w, h).fill('#deefff');
   this.winterTintGfx.alpha = snow * 0.10;
  }
  if (!low) {
   const mistTop = h * 0.70;
   const mistAlpha = Math.min(0.85, 0.35 + rain * 0.45 + (snow > 0 ? snow * 0.25 : 0));
   const shiftY = Math.sin(t * 0.22) * 3;
   this.forestMistSprite.visible = true;
   this.forestMistSprite.texture = this.textures.linearGradient(
    'forest-mist',
    [[0, '#d8e9df00'], [0.45, '#d8e9df18'], [1, '#d8e9df35']],
    128,
    true
   );
   this.forestMistSprite.position.set(0, mistTop + shiftY);
   this.forestMistSprite.setSize(w, h - mistTop + 10);
   this.forestMistSprite.alpha = mistAlpha;
  }
 }

 drawActorFrames(pair, atlas, rectA, rectB, blend, destX, destY, destW, destH) {
  const item = this.textures.entry(atlas);
  const useTwo = blend > 0.001 && blend < 0.999 && rectB;
  const primaryRect = (!useTwo && blend >= 0.5 && rectB) ? rectB : rectA;
  pair.base.texture = this.textures.frame(atlas, primaryRect[0], primaryRect[1], primaryRect[2], primaryRect[3]);
  pair.base.position.set(destX, destY);
  pair.base.setSize(destW, destH);
  pair.base.alpha = 1;
  pair.base.tint = 0xffffff;
  if (useTwo) {
   pair.blend.visible = true;
   pair.blend.texture = this.textures.frame(item.full, rectB[0], rectB[1], rectB[2], rectB[3]);
   pair.blend.position.set(destX, destY);
   pair.blend.setSize(destW, destH);
   pair.blend.alpha = blend;
   pair.blend.tint = 0xffffff;
  } else {
   pair.blend.visible = false;
  }
 }

 renderLivingSide(sideView, winterDisplayStage, { x, y, upper = false, width = TREE_WIDTH, length = 900, variant = 0, snow = 0, rain = 0, lean = 0 }) {
  sideView.hideAllParts();
  sideView.visible = true;
  if (lean) {
   sideView.setFromMatrix(this.tempMatrix.set(1, 0, lean, 1, -lean * y, 0));
  }
  const kind = upper ? 'upper' : 'lower';
  const treeSnow = PERF_AB_VARIANT === 'snow-mask-off' ? 0 : snow;
  const precomposedLevel = PRECOMPOSED_SNOW_ACTIVE ? precomposedSnowStage(treeSnow) : 0;
  maybePrefetchFirstWinterStage(treeSnow, precomposedLevel);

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
  const barkTex = this.livingBarkTexture(barkImg, kind, variantIdx, f);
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
   this._winterStageStream?.markFirstDraw(packed[0], this.winterSceneTime);
   if (PRECOMPOSED_SNOW_COMPACT_STAGES && winterStageCacheMetrics.activeStage !== packed[0]) {
    winterStageCacheMetrics.copies++;
    winterStageCacheMetrics.predecodedHits++;
    winterStageCacheMetrics.activeStage = packed[0];
    winterStageCacheMetrics.activePage = packed[0];
    winterStageCacheMetrics.onCopy?.({ stage: packed[0], page: packed[0], compact: true, predecoded: true, warmup: false, copyMs: 0 });
   }
   sideView.cap.visible = true;
   sideView.cap.texture = this.textures.frame(capImage, packed[1], packed[2], packed[3], packed[4]);
   sideView.cap.position.set(px, upper ? join : y - f.anchor[1] * s);
   sideView.cap.setSize(packed[3] * s, packed[4] * s);
  } else {
   if(snowImg4)this._winterStageStream?.markFirstDraw(winterDisplayStage,this.winterSceneTime);
   const capSrcY = upper ? sy + splice : sy + (treeSnow > 0 ? 0 : cy);
   const capSrcH = upper ? snowyTipEnd - splice : splice - (treeSnow > 0 ? 0 : cy);
   const capDestY = upper ? join : y + ((treeSnow > 0 ? 0 : cy) - f.anchor[1]) * s;
   sideView.cap.visible = true;
   sideView.cap.texture = this.textures.frame(image, sx + cx, capSrcY, cw, capSrcH);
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
     sideView.wet.texture = this.textures.frame(wImg, wf.rect[0] + x0 - wf.offset[0], wf.rect[1] + y0 - wf.offset[1], sw, sh);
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
    sideView.snowOverlay.texture = this.textures.frame(overlay, sx + cx, srcY, cw, srcH);
    sideView.snowOverlay.position.set(px, destY);
    sideView.snowOverlay.setSize(cw * s, srcH * s);
    const maskKey = `${rx.toFixed(1)}:${ry.toFixed(1)}:${colW.toFixed(2)}:${rh.toFixed(1)}:${reveal}`;
    if (sideView._snowMaskKey !== maskKey) {
     sideView._snowMaskKey = maskKey;
     sideView.snowMask.clear();
     for (let i = 0; i < 32; i++) {
      const ch = snowRevealHeight(reveal, i);
      if (ch > 0) sideView.snowMask.rect(rx + i * colW, ry, colW, rh * ch);
     }
     sideView.snowMask.fill(0xffffff);
    }
   }
  }
 }

 renderVariantSide(sideView, winterDisplayStage, { x, y, upper, kind, breakAge, snow = 0, rain = 0, visibleReach = 1000, lean = 0 }) {
  sideView.hideAllParts();
  const image = images.get('tree-variants');
  const index = TREE_VARIANT_INDEX[kind] ?? -1;
  if (!image || index < 0) { sideView.visible = false; return; }
  sideView.visible = true;
  const syFactor = upper ? -1 : 1;
  if (lean) {
   sideView.setFromMatrix(this.tempMatrix.set(1, 0, lean * syFactor, syFactor, x, y));
  } else {
   sideView.position.set(x, y);
   sideView.scale.set(1, syFactor);
  }

  const precomposedLevel = PRECOMPOSED_SNOW_ACTIVE && !upper && breakAge === undefined ? precomposedSnowStage(snow) : 0;
  if (!upper && breakAge === undefined) maybePrefetchFirstWinterStage(snow, precomposedLevel);
  const capArt = resolveWinterCapArt({ winterDisplayStage }, 'special', precomposedLevel, index);
  const packed = capArt?.packed ?? null;
  const preparedVariant = capArt?.image ?? null;
  const sx = (index % 2) * TREE_CELL;
  const sy = Math.floor(index / 2) * TREE_CELL;
  const scale = TREE_WIDTH / TREE_CORE_WIDTH;
  const splice = TREE_SPLICES[index];
  const join = (splice - TREE_CAP_Y) * scale;
  const left = -TREE_CELL * scale / 2;
  const barkTex = this.variantBarkTexture(image, index);

  if (breakAge === undefined || breakAge < .055) {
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
    this._winterStageStream?.markFirstDraw(packed[0], this.winterSceneTime);
    sideView.cap.texture = this.textures.frame(preparedVariant, packed[1], packed[2], packed[3], packed[4]);
    sideView.cap.position.set(left, -TREE_CAP_Y * scale);
    sideView.cap.setSize(TREE_CELL * scale, splice * scale);
   } else {
    sideView.cap.texture = this.textures.frame(image, sx, sy + TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y);
    sideView.cap.position.set(left, 0);
    sideView.cap.setSize(TREE_CELL * scale, join);
   }

   if (rain > 0 && breakAge === undefined) {
    sideView.wet.visible = true;
    sideView.wet.alpha = rain * .42;
    if (index === 0) {
     const wCap = this.textures.wetVariant0Cap(image);
     if (wCap) {
      sideView.wet.texture = this.textures.frame(wCap, 0, TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y);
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
       sideView.wet.texture = this.textures.frame(wImg, wf.rect[0] + x0 - wf.offset[0], wf.rect[1] + y0 - wf.offset[1], sw, sh);
       sideView.wet.position.set(left + x0 * scale, (y0 - TREE_CAP_Y) * scale);
       sideView.wet.setSize(sw * scale, sh * scale);
      }
     }
    }
   }

   if (snow > 0 && !upper && breakAge === undefined && !PRECOMPOSED_SNOW_ACTIVE && PERF_AB_VARIANT !== 'snow-mask-off') {
    const snowImg = images.get('tree-variants-snow');
    if (snowImg) {
     const reveal = Math.round(Math.min(1, Math.max(0, snow)) * 256) / 256;
     const w = TREE_CELL * scale, h = splice * scale, colW = w / 32;
     const rx = left, ry = -TREE_CAP_Y * scale;
     sideView.snowRevealGroup.visible = true;
     sideView.snowMask.visible = true;
     sideView.snowOverlay.texture = this.textures.frame(snowImg, sx, sy, TREE_CELL, splice);
     sideView.snowOverlay.position.set(rx, ry);
     sideView.snowOverlay.setSize(w, h);
     const maskKey = `v:${rx.toFixed(1)}:${ry.toFixed(1)}:${w.toFixed(1)}:${h.toFixed(1)}:${reveal}`;
     if (sideView._snowMaskKey !== maskKey) {
      sideView._snowMaskKey = maskKey;
      sideView.snowMask.clear();
      for (let i = 0; i < 32; i++) {
       const ch = snowRevealHeight(reveal, i);
       if (ch > 0) sideView.snowMask.rect(rx + i * colW, ry, colW, h * ch);
      }
      sideView.snowMask.fill(0xffffff);
     }
    }
   }

   if (breakAge !== undefined) {
    sideView.fracture.visible = true;
    sideView.fracture.clear()
     .moveTo(-9, 6).lineTo(2, 23).lineTo(-5, 39).lineTo(11, 57).lineTo(2, 83)
     .stroke({ color: '#2b180e', width: 3.5, cap: 'round', join: 'round' })
     .moveTo(2, 23).lineTo(-14, 30).lineTo(-22, 38)
     .moveTo(-5, 39).lineTo(12, 44).lineTo(21, 56)
     .moveTo(11, 57).lineTo(-3, 69)
     .stroke({ color: '#3e2723', width: 1.8, cap: 'round', join: 'round' })
     .moveTo(-8, 8).lineTo(3, 24).lineTo(-4, 40).lineTo(12, 58)
     .stroke({ color: '#8d6e63', width: 1 });
   }
  } else {
   const elapsed = breakAge - .055;
   sideView.alpha = Math.max(0, 1 - elapsed / .26);
   sideView.shardsGroup.visible = true;
   const capTex = this.textures.frame(image, sx, sy + TREE_CAP_Y, TREE_CELL, splice - TREE_CAP_Y);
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

 emitBreath(x, y, snow, time, period = 2.4, duration = 0.45, dirX = 1, speedX = 18, liftY = -8, puffs = 3, sizeMultiplier = 1) {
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
   const tex = this.textures.frame(breathImg, frame * 128, 0, 128, 128);
   const signX = dirX < 0 ? -1 : 1;
   this.breathLayer.emit(tex, px, py, signX * (dw / 128), dh / 128, 0, pa, 0xffffff, 0.35, 0.5);
  }
 }

 drawBirdLayer(props, pair, holder, blinkHolder, blinkEye, blinkMask, fxGfx, sparkle1, sparkle2, notePair, winterDisplayStage, forHome = false) {
  const {
   x, y, scale = 1, angle = 0, time = 0, reduced = false, reaction = 0,
   defeated = false, impactProgress = 0, turbo = false, stamina = 1,
   perched = false, surprise = false, won = false, landing = null,
   snow = 0, rain = 0, low = false
  } = props;
  if (!images.has('chaua-atlas')) { holder.visible = false; return; }
  holder.visible = true;
  if (!forHome) {
   if (holder === this.birdHolder) this.birdTurboGfx.visible = false;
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
   const placement = playerFlightPlacement(props, this.birdPlacementScratch);
   bx = placement.x; by = placement.y; rot = placement.angle;
  }
  holder.position.set(bx, by);
  holder.rotation = rot;

  if (!forHome && turbo && !perched && !reduced) {
   this.birdTurboGfx.visible = true;
   this.drawTurboFlames(this.birdTurboGfx, size, time);
  }

  const action = parrotAction(props);
  let drewAction = false;
  if (action) {
   const sheetImg = actionSheets.get(action.sheet);
   const def = ACTION_SHEET_DEFS[action.sheet];
   if (!sheetImg || !def) throw new Error(`Required action atlas is not ready: ${action.sheet}`);
   const idx = Math.min(def.frames.length - 1, Math.max(0, Math.floor(action.frame)));
   const [sx, sy] = def.frames[idx].rect;
   const r = [sx, sy, def.cell, def.cell];
   this.drawActorFrames(pair, sheetImg, r, null, 0, -77 * scale, -77 * scale, 154 * scale, 154 * scale);
   drewAction = true;
  } else {
   const atlas = images.get('chaua-atlas');
   const data = SPRITES.chaua;
   if (perched && !surprise && !defeated && landing === null) {
    const f12 = data.frames[12];
    this.drawActorFrames(pair, atlas, f12.rect, null, 0, -f12.anchor[0] * factor, -f12.anchor[1] * factor, f12.rect[2] * factor, f12.rect[3] * factor);
    const closed = clip.frame === 13 ? 1 - clip.blend : clip.next === 13 ? clip.blend : 0;
    if (closed > 0) {
     const f13 = data.frames[13];
     const openEye = f12.eye;
     blinkHolder.visible = true;
     blinkMask.visible = true;
     blinkEye.texture = this.textures.frame(atlas, f13.rect[0], f13.rect[1], f13.rect[2], f13.rect[3]);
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
    this.drawActorFrames(
     pair, atlas, fA.rect, fB.rect, clip.blend,
     -fA.anchor[0] * factor, -fA.anchor[1] * factor,
     fA.rect[2] * factor, fA.rect[3] * factor
    );
   }
  }

  if (forHome) return;

  const fa = SPRITES.chaua.frames[clip.frame].eye, fb = SPRITES.chaua.frames[clip.next].eye;
  const ex = (fa[0] + (fb[0] - fa[0]) * clip.blend - 192) * factor;
  const ey = (fa[1] + (fb[1] - fa[1]) * clip.blend - 192) * factor;

  if (defeated || surprise) {
   if (!drewAction) {
    fxGfx.visible = true;
    fxGfx.clear();
    this.drawSpiralEye(fxGfx, ex, ey, size * .027, reduced ? 0 : time);
    if (!reduced) this.drawOrbitingStars(fxGfx, ex, ey - size * .35, size, time);
   }
  } else if (reaction > 0 && !reduced) {
   const progress = Math.max(0, Math.min(1, 1 - reaction / 0.26));
   const floatY = -progress * 34;
   const wobble = Math.sin(progress * 15) * 6;
   const nbx = size * .44, nby = -size * .08;
   notePair.container.visible = true;
   positionTextPair(notePair, '♪', nbx + 10 + wobble, nby - 10 + floatY, 18, '#ffe959', '#223d16', 'center', 'middle', 1);
   const sparkTex = this.textures.miniSparkleTexture();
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
  } else if (stamina < .28 && !reduced && !perched) {
   fxGfx.visible = true;
   fxGfx.clear();
   this.drawSweatDrops(fxGfx, ex, ey, size, time);
  }

  if (turbo && !perched && !reduced) {
   fxGfx.visible = true;
   if (defeated || surprise || stamina >= .28) fxGfx.clear();
   for (let i = 0; i < 3; i++) {
    const off = ((time * 800 + i * 45) % (size * 1.2)) - size * 0.6;
    const ly = (i - 1) * (size * 0.22);
    fxGfx.moveTo(-off - size * 0.2, ly).lineTo(-off, ly)
     .stroke({ color: '#ffffffaa', width: 2.2, cap: 'round' });
   }
  }
  if (won && !reduced) {
   fxGfx.visible = true;
   if (!turbo && !(defeated || surprise) && stamina >= .28) fxGfx.clear();
   for (let i = 0; i < 2; i++) {
    const phase = (time * 1.5 + i * 0.5) % 1;
    const hx = Math.sin(phase * 4 + i) * 12;
    const hy = -size * .25 - phase * 35;
    const hs = (0.7 + phase * 0.4) * Math.sin(phase * Math.PI);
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
    ? { sheet: action.sheet, frame: action.frame, rect: [-77 * scale, -77 * scale, 154 * scale, 154 * scale] }
    : { sheet: 'chaua', frame: perched ? 12 : clip.blend < .5 ? clip.frame : clip.next, rect: [-192 * factor, -192 * factor, 384 * factor, 384 * factor] };
   this.setActorTransform(bx, by, rot, 1, 1);
   this.actorWeatherSink.worldMode = false;
   props.weather.actor(
    this.actorWeatherSink,
    { id: 'chaua', pose: weatherPose, moving: (props.flapImpulse || 0) > .1 || !!action && action.frame >= 2 && action.frame <= 4, hidden: defeated || surprise }
   );
  }

  if ((props.cold ?? snow) > .18 && !perched && !defeated && !surprise && !turbo) {
   const activity = Math.min(1, Math.abs(props.vy || 0) / 950 + (props.flapImpulse || 0) * .55);
   const breath = winterBreathSettings('chaua', props.cold ?? snow, time, { low, reduced, activity });
   if (breath) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const lx = 44 * scale, ly = 2 * scale;
    this.emitBreath(
     bx + cos * lx - sin * ly, by + sin * lx + cos * ly,
     breath.strength, breath.time, breath.period, breath.duration,
     1, breath.speedX * scale, breath.liftY * scale, breath.puffs, breath.sizeMultiplier
    );
   }
  }
 }

 drawSpiralEye(g, ex, ey, r, t) {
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

 drawOrbitingStars(g, hx, hy, size, t) {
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
   const pts = [];
   for (let j = 0; j < 10; j++) {
    const rad = (j % 2 === 0 ? 10 : 4.6) * s;
    const a = (j * Math.PI) / 5 - Math.PI / 2 + starRot;
    pts.push(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
   }
   g.poly(pts).fill(depth < -0.2 ? '#e5be00' : '#ffe44d').stroke({ color: '#8c6600', width: 1.5 });
  }
 }

 drawSweatDrops(g, hx, hy, size, t) {
  for (let i = 0; i < 2; i++) {
   const dropPhase = (t * 2.6 + i * 0.5) % 1;
   const dx = hx - dropPhase * 36, dy = hy - 4 + dropPhase * 20;
   const alpha = Math.max(0, Math.sin(dropPhase * Math.PI));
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

 drawTurboFlames(g, size, t) {
  g.clear();
  const stops = [
   [[0, '#ff3700ee'], [.6, '#ff8000cc'], [1, '#ff370000']],
   [[0, '#ffbb00ee'], [.5, '#ffe600cc'], [1, '#ff800000']],
   [[0, '#ffffff'], [.4, '#ffffaacc'], [1, '#ffea0000']]
  ];
  const tailX = -size * 0.44, tailY = size * 0.06;
  for (let f = 0; f < 3; f++) {
   const angle = 0.08 * (f - 1) + Math.sin(t * 30 + f) * 0.06;
   const len = size * 0.46 + Math.sin(t * 40 + f * 2) * (size * 0.15);
   const w = size * 0.10 - f * (size * 0.02);
   const tex = this.textures.linearGradient(`turbo:${f}`, stops[f], 64, false);
   g.save();
   g.translateTransform(tailX, tailY);
   g.rotateTransform(angle);
   g.beginPath()
    .moveTo(2, -w * 0.6)
    .quadraticCurveTo(-0.5 * len, -w, -len, 0)
    .quadraticCurveTo(-0.5 * len, w, 2, w * 0.6)
    .closePath()
    .fill({ texture: tex, matrix: new Matrix(-len / 64, 0, 0, w * 2, 0, -w) });
   g.restore();
  }
 }

 renderHome(width, height, dpr, time, reduced, options = {}) {
  this.beginFrame(width, height, dpr);
  const mobile = width <= 700;
  this.drawBackground(time, 0, 0, !mobile, reduced, 1, 0, 0, 0, 0, null, 250, null, options.decoration || 'high');
  if (mobile) {
   this.homeWashContainer.visible = true;
   this.homeDesktopWash.visible = false;
   this.homeMobileWashRect.visible = true;
   this.homeMobileWashRect.clear().rect(0, 0, width, height * .5).fill('#f0f1da');
   this.homeMobileWashGrad.visible = true;
   this.homeMobileWashGrad.texture = this.textures.linearGradient('home-mobile-wash', [[0, '#f0f1da'], [1, '#f0f1da00']], 128, true);
   this.homeMobileWashGrad.position.set(0, height * .5);
   this.homeMobileWashGrad.setSize(width, height * .28);
  }
  if (!options.homeHideCharacter && (!options.homeMobileLayout || options.homePreview)) {
   const { x, y, scale, clip } = options.homePreview || homePerchLayout(width, height);
   this.homeForegroundContainer.visible = true;
   this.homeForegroundContainer.position.set(x, y);
   if (clip) {
    this.homeClipMask.visible = true;
    const key = `${clip.x}:${clip.y}:${clip.width}:${clip.height}`;
    if (this._homeClipKey !== key) {
     this._homeClipKey = key;
     this.homeClipMask.clear().rect(clip.x, clip.y, clip.width, clip.height).fill(0xffffff);
    }
    this.homeForegroundContainer.mask = this.homeClipMask;
   } else {
    this.homeClipMask.visible = false;
    this.homeForegroundContainer.mask = null;
   }
   if (images.has('chaua-atlas')) {
    const f = FOREST_ART.lower[3], s = (scale * 95) / (f.core[1] - f.core[0]);
    const perch = f.perch;
    const footX = scale * 1.3 * 9.65 * 27.7027 / 60;
    const support = scale * 5 + birdFoot(scale * 1.3);
    this.renderLivingSide(this.homeRefugeView, undefined, {
     x: footX - (perch[0] - f.anchor[0]) * s,
     y: support - 4 - (perch[1] - f.anchor[1]) * s,
     width: scale * 95,
     length: 900,
     variant: 3
    });
   }
   this.drawBirdLayer(
    { x: 0, y: scale * 5, scale: scale * 1.3, perched: true, wing: reduced ? .08 : .07 + Math.sin(time * .9) * .06, time, reduced },
    this.homeBirdPair, this.homeBirdHolder, this.homeBirdBlinkHolder, this.homeBirdBlinkEye, this.homeBirdBlinkMask,
    this.birdFxGfx, this.birdReactionSp1, this.birdReactionSp2, this.birdReactionNote, undefined, true
   );
  }
  if (!mobile) {
   this.homeLeafA.visible = true;
   this.homeLeafA.texture = this.textures.leafTexture('#b0c16c', '#497e49', 75);
   this.homeLeafA.anchor.set(0.5);
   this.homeLeafA.position.set(width * .985, height * .38);
   this.homeLeafA.rotation = -1.15;
   this.homeLeafB.visible = true;
   this.homeLeafB.texture = this.textures.leafTexture('#a5b96b', '#47794b', 55);
   this.homeLeafB.anchor.set(0.5);
   this.homeLeafB.position.set(width * .965, height * .34);
   this.homeLeafB.rotation = -.5;
  }
  this.finishFrame();
 }

 renderGame(game, width, height, dpr, reduced, visualTime = 0, options = {}) {
  this.beginFrame(width, height, dpr);
  const sceneTime = game.sceneTime ?? game.elapsed;
  this.winterSceneTime = sceneTime;
  const decoration = options.decoration || 'high';
  const low = decoration === 'low';
  const probe = activeProbe;

  const rain = journeyRain(game, game.tutorial);
  const storm = journeyStorm(game, game.mode, game.tutorial);
  const fog = journeyFog(game, game.tutorial);
  const wind = journeyWind(game, game.mode, game.tutorial);
  const snow = surfaceSnow(game);
  this._winterStageStream = options.winterStageStream ?? null;
  const winterDisplayStage = this._winterStageStream?.update(this.streamSink, snow);
  const wet = game.surfaceWeather?.wet ?? rain;
  const winter = winterAmount(game);
  const weatherMotion = (options.weatherMotion || this.weatherMotion).advance(sceneTime, {
   wind, storm, speed: game.speed || 250, seed: `${game.seed}:${game.tutorial ? 'training' : 'flight'}`
  });

  const bgAt = probe ? probe.begin('render.background') : 0;
  this.drawBackground(
   sceneTime, game.distance, game.stage, false, reduced,
   reduced ? 1 : Math.min(1, game.stageAge / 4),
   rain, storm, fog, wind, game.tutorial ? null : game, game.speed || 250, weatherMotion, decoration
  );
  if (probe) probe.end('render.background', bgAt);

  const baseView = options.getViewport?.() ?? flightViewport(width, height, options.safeInsets);
  const resetCamera = !Number.isFinite(this.cameraTime) || sceneTime < this.cameraTime;
  this.cameraTop = advanceFlightCamera(baseView, game.y, resetCamera ? undefined : this.cameraTop, sceneTime - (this.cameraTime ?? sceneTime), reduced);
  this.cameraTime = sceneTime;
  const view = { ...baseView, worldTop: this.cameraTop };
  const s = view.scale;

  let shakeX = 0, shakeY = 0;
  if (!reduced && game.shakeTime > 0 && game.shakeDuration > 0) {
   const mag = (game.shakeIntensity || 6) * (game.shakeTime / game.shakeDuration);
   shakeX = Math.sin(game.shakeTime * 65) * mag;
   shakeY = Math.cos(game.shakeTime * 80) * mag;
  }

  const needHorizClip = view.x > 0.5 || view.w < width - 0.5;
  const needViewClip = needHorizClip || view.y > 0.5 || view.h < height - 0.5;
  if (needHorizClip) {
   this.horizMask.visible = true;
   const hk = `${view.x}:${view.w}:${height}`;
   if (this._horizMaskKey !== hk) { this._horizMaskKey = hk; this.horizMask.clear().rect(view.x, 0, view.w, height).fill(0xffffff); }
   this.worldTreesContainer.mask = this.horizMask;
  } else {
   this.horizMask.visible = false;
   this.worldTreesContainer.mask = null;
  }
  if (needViewClip) {
   this.viewMask.visible = true;
   const vk = `${view.x}:${view.y}:${view.w}:${view.h}`;
   if (this._viewMaskKey !== vk) { this._viewMaskKey = vk; this.viewMask.clear().rect(view.x, view.y, view.w, view.h).fill(0xffffff); }
   this.worldActorsContainer.mask = this.viewMask;
  } else {
   this.viewMask.visible = false;
   this.worldActorsContainer.mask = null;
  }

  const worldTx = view.x - view.worldLeft * s + shakeX;
  const worldTy = view.y - view.worldTop * s + shakeY;
  this.worldTreesContainer.visible = true;
  this.worldTreesInner.position.set(worldTx, worldTy);
  this.worldTreesInner.scale.set(s, s);
  this.worldActorsContainer.visible = true;
  this.worldActorsInner.position.set(worldTx, worldTy);
  this.worldActorsInner.scale.set(s, s);

  const animalWeather = options.animalWeather || this.animalWeather;
  const treeDrips = options.treeDrips || this.treeDrips;
  animalWeather.begin(this.worldIdentityCtx, {
   time: sceneTime, seed: game.seed, speed: game.speed, wind, snow, snowfall: winter, wet, rain, reduced, low
  });

  const renderBounds = this.renderBoundsScratch;
  renderBounds.top = view.worldTop - (view.y + Math.abs(shakeY) + 64) / s;
  renderBounds.bottom = view.worldTop + (height - view.y + Math.abs(shakeY) + 64) / s;
  renderBounds.winter = winter; renderBounds.wind = wind; renderBounds.rain = rain;

  const treesAt = probe && probe.deep ? probe.begin('render.trees') : 0;
  for (let i = 0; i < game.entities.length; i++) {
   const e = game.entities[i];
   if (e.kind !== 'wood') continue;
   if (options.drawOffscreenEntitiesForTest !== true && Number.isFinite(e.x) && (e.x < view.worldLeft - 320 || e.x > view.worldLeft + view.worldWidth + 320)) continue;
   this.drawObstacle(this.treePairPool.acquire(), e, game, reduced, renderBounds, low, winterDisplayStage, animalWeather);
  }
  const dripsBounds = this.dripsBoundsScratch;
  dripsBounds.left = view.worldLeft;
  dripsBounds.right = view.worldLeft + view.worldWidth;
  dripsBounds.bottom = renderBounds.bottom;
  treeDrips.draw(this.dripSink, game, sceneTime, game.surfaceWeather?.drip ?? 0, wind, low, reduced, dripsBounds);
  if (probe && probe.deep) probe.end('render.trees', treesAt);

  // Player trails & power fades
  const trailsGfx = this.trailsGfx;
  trailsGfx.clear();
  let hasTrails = false;
  if (game.pepper > 0) {
   const rem = Math.min(1, game.pepper / 2);
   const r = (46 + 14 * rem) * (reduced ? 1 : 1 + Math.sin(game.elapsed * 12) * 0.08);
   this.pepperAuraSprite.visible = true;
   this.pepperAuraSprite.texture = this.textures.radialGradient(
    'chaua-pepper-aura', [[0, '#ff523366'], [0.5, '#ff883344'], [1, '#ff330000']], 128, 8 / 60
   );
   this.pepperAuraSprite.position.set(game.x - r, game.y - r);
   this.pepperAuraSprite.setSize(r * 2, r * 2);
   this.pepperAuraSprite.alpha = 0.5 + 0.5 * rem;
   if (!reduced) {
    hasTrails = true;
    const baseAlpha = 0.5 + 0.5 * rem;
    for (let i = 1; i <= 8; i++) {
     const tx = game.x - i * 14;
     const ty = game.y + Math.sin(game.elapsed * 16 - i * 0.8) * 8;
     const sz = (8 - i) * 1.5;
     const tc = PEPPER_TRAIL_COLORS[i - 1];
     trailsGfx.save();
     trailsGfx.translateTransform(tx, ty);
     trailsGfx.rotateTransform(-0.2);
     trailsGfx.ellipse(0, 0, Math.max(.1, sz * 1.8), Math.max(.1, sz * 0.8)).fill({ color: tc.color, alpha: tc.alpha * baseAlpha });
     trailsGfx.restore();
    }
    for (let i = 0; i < 4; i++) {
     const lx = ((game.elapsed * 800 + i * 220) % (view.w + 200)) - 100;
     const ly = 80 + (i * 135) % (HEIGHT - 160);
     trailsGfx.moveTo(lx, ly).lineTo(lx - 60 - i * 20, ly);
    }
    trailsGfx.stroke({ color: '#ffecd1', alpha: 0.4 * baseAlpha, width: 1.8 });
   }
  }
  if (game.feather > 0) {
   const rem = Math.min(1, game.feather / 3);
   const r = (66 + 18 * rem) * (reduced ? 1 : 1 + Math.sin(game.elapsed * 3) * 0.06);
   this.featherAuraSprite.visible = true;
   this.featherAuraSprite.texture = this.textures.radialGradient(
    'chaua-feather-aura',
    [[0, 'rgba(255, 235, 140, 0.45)'], [0.65, 'rgba(255, 205, 60, 0.28)'], [1, 'rgba(255, 216, 80, 0)']],
    128, 16 / 84
   );
   this.featherAuraSprite.position.set(game.x - r, game.y - r);
   this.featherAuraSprite.setSize(r * 2, r * 2);
   this.featherAuraSprite.alpha = 0.5 + 0.5 * rem;
   if (!reduced) {
    hasTrails = true;
    const baseAlpha = 0.5 + 0.5 * rem;
    for (let i = 1; i < 9; i++) {
     const fc = FEATHER_TRAIL_COLORS[i - 1];
     trailsGfx.ellipse(game.x - i * 11, game.y + Math.sin(game.elapsed * 7 - i) * 8, 4 * (1 - i / 10), 4)
      .fill({ color: fc.color, alpha: fc.alpha * baseAlpha });
    }
   }
  }
  if (game.powerFade > 0) {
   hasTrails = true;
   trailsGfx.circle(game.x, game.y, reduced ? 48 : 48 + (1 - game.powerFade / .5) * 22)
    .stroke({ color: '#ebd586', width: 2, alpha: game.powerFade / .5 });
  }

  // Routes + Entities
  this.routesMap.forEach((l) => { l.length = 0; this.routesLists.push(l); });
  this.routesMap.clear();
  for (let i = 0; i < game.entities.length; i++) {
   const e = game.entities[i];
   if (e.kind === 'fruit' && e.route !== undefined && !e.collected) {
    let list = this.routesMap.get(e.route);
    if (!list) { list = this.routesLists.pop() || []; this.routesMap.set(e.route, list); }
    list.push(e);
   }
  }
  this.routesMap.forEach((fruit) => {
   if (fruit.length > 1) {
    if (fruit.length === 2) {
     if (fruit[0].x > fruit[1].x) { const tmp = fruit[0]; fruit[0] = fruit[1]; fruit[1] = tmp; }
    } else fruit.sort((a, b) => a.x - b.x);
    hasTrails = true;
    const path = new GraphicsPath().moveTo(fruit[0].x, fruit[0].y);
    for (let i = 1; i < fruit.length; i++) path.lineTo(fruit[i].x, fruit[i].y);
    trailsGfx.path(dashPath(path, ROUTE_LINE_DASH))
     .stroke({ color: fruit[0].optional ? '#f4d77caa' : '#e9f3cf99', width: 2 });
   }
  });

  const visibleLeft = view.worldLeft, visibleRight = view.worldLeft + view.worldWidth;
  for (let i = 0; i < game.entities.length; i++) {
   const e = game.entities[i];
   if (e.kind === 'wood') continue;
   const margin = e.kind === 'hawk' ? 180 : 100;
   const drawSprite = options.drawOffscreenEntitiesForTest === true || !Number.isFinite(e.x) || (e.x >= visibleLeft - margin && e.x <= visibleRight + margin);
   if (e.kind === 'hawk') {
    if (e.warning > 0 || (!e.harmless && e.x > game.x + 180)) {
     hasTrails = true;
     const path = new GraphicsPath();
     if (e.attackKind) {
      for (let k = 0; k <= 20; k++) {
       const xx = e.startX + (e.targetX - e.startX) * k / 20, yy = predictedHawkY(e, xx);
       if (k === 0) path.moveTo(xx, yy); else path.lineTo(xx, yy);
      }
     } else {
      path.moveTo(e.targetX, e.targetY).lineTo(e.startX, e.startY);
     }
     trailsGfx.path(dashPath(path, HAWK_LINE_DASH))
      .stroke({ color: e.targetLocked ? '#a85b34aa' : '#755a45aa', width: 2 });
    }
    if (e.warning <= 0 && drawSprite) {
     this.drawHawk(this.hawkPool.acquire()._slot, e, reduced ? 0 : sceneTime, reduced, snow, rain, low, winter, animalWeather);
    }
   } else if (!e.collected && drawSprite) {
    this.drawPickup(e, game.elapsed, reduced, low, snow, wet);
   }
  }
  trailsGfx.visible = hasTrails;

  // Shield
  const auraAt = probe && probe.deep ? probe.begin('render.shieldAura') : 0;
  if (game.shield || game.invincible > 0) {
   const r = 68, auraR = r + 10;
   this.shieldContainer.visible = true;
   this.shieldContainer.alpha = game.shield ? 0.95 : 0.45;
   this.shieldAuraSprite.texture = this.textures.radialGradient(
    'chaua-shield-aura',
    [[0, 'rgba(46, 245, 195, 0.04)'], [0.7, 'rgba(46, 245, 195, 0.28)'], [1, 'rgba(46, 245, 195, 0)']],
    128, 38 / auraR
   );
   this.shieldAuraSprite.position.set(game.x - auraR, game.y - auraR);
   this.shieldAuraSprite.setSize(auraR * 2, auraR * 2);
   this.shieldSolidRing.texture = this.textures.shieldRingTexture();
   this.shieldSolidRing.position.set(game.x - 72, game.y - 72);
   this.shieldSolidRing.setSize(144, 144);
   const shieldImg = images.get('shield');
   if (game.shield) {
    this.shieldDashedRing.visible = false;
    const baseAngle = reduced ? 0 : game.elapsed * 1.2;
    const fw = 30;
    const fh = shieldImg ? fw * shieldImg.naturalHeight / shieldImg.naturalWidth : 30;
    const leafTex = shieldImg ? this.textures.entry(shieldImg).full : this.textures.featherTexture('#d7edab');
    for (let i = 0; i < 8; i++) {
     const a = i * TAU / 8 + baseAngle;
     const sp = this.shieldLeaves[i];
     sp.visible = true;
     sp.texture = shieldImg ? leafTex : this.textures.featherTexture(i % 2 ? '#d7edab' : '#8fb969');
     sp.anchor.set(0.5);
     sp.position.set(game.x + Math.cos(a) * r, game.y + Math.sin(a) * r);
     sp.rotation = a + Math.PI / 2;
     sp.setSize(fw, fh);
    }
   } else {
    for (const sp of this.shieldLeaves) sp.visible = false;
    this.shieldDashedRing.visible = true;
    this.shieldDashedRing.texture = this.textures.shieldDashedRingTexture();
    this.shieldDashedRing.position.set(game.x - 54, game.y - 54);
    this.shieldDashedRing.setSize(108, 108);
   }
  }
  if (probe && probe.deep && auraAt) probe.end('render.shieldAura', auraAt, { active: !!(game.shield || game.invincible > 0) });

  // Refuge
  if (game.refuge) {
   const f = FOREST_ART.lower[3], rs = 215 / (f.core[1] - f.core[0]);
   const perch = f.perch;
   const support = 320 + birdFoot(1.04);
   this.renderLivingSide(this.refugeView, winterDisplayStage, {
    x: game.refuge.x + 7 - (perch[0] - f.anchor[0]) * rs,
    y: support - 4 - (perch[1] - f.anchor[1]) * rs,
    width: 215, length: 900, variant: 3, snow, rain: wet
   });
  }

  // Player Chaua
  const isDefeated = (game.state === 'ended' && !game.won) || game.state === 'impact';
  const impactProg = game.state === 'impact'
   ? Math.max(0, Math.min(1, (ACTION_TIMINGS.parrotImpact - (game.impactRemaining || 0)) / ACTION_TIMINGS.parrotRecoil))
   : (game.state === 'ended' && !game.won ? 1 : 0);
  const contact = woodContactPosition(game, impactProg, reduced);
  const birdAt = probe && probe.deep ? probe.begin('render.bird') : 0;
  this.drawBirdLayer({
   x: contact.x, y: contact.y, scale: 1.04, perched: game.state === 'ended' && game.won,
   cold: winter, angle: game.angle, wing: reduced ? .2 : game.wing,
   time: (game.state === 'impact' || (game.state === 'ended' && game.won)) ? visualTime : sceneTime,
   landing: game.arrival && !game.won ? Math.min(1, game.arrival.age / 1.6) : null,
   reaction: game.collectPulse, flapImpulse: game.flapImpulse || 0, vy: game.vy || 0, reduced,
   shieldHitAge: game.hit && game.invincible > 0 ? game.hit.age : null,
   defeated: isDefeated, impactProgress: impactProg, turbo: (game.pepper || 0) > 0,
   stamina: game.stamina !== undefined ? game.stamina : 1, won: game.state === 'ended' && game.won,
   snow, rain, low, weather: animalWeather
  }, this.birdPair, this.birdHolder, this.birdBlinkHolder, this.birdBlinkEye, this.birdBlinkMask,
   this.birdFxGfx, this.birdReactionSp1, this.birdReactionSp2, this.birdReactionNote, winterDisplayStage, false);
  if (probe && probe.deep) probe.end('render.bird', birdAt);

  // Gameplay particles & AnimalWeather
  const partAt = probe && probe.deep ? probe.begin('render.particles') : 0;
  if (!reduced && game.particles.length) {
   const limit = low ? Math.min(32, game.particles.length) : game.particles.length;
   const discTex = this.textures.circleDiscTexture();
   const chipTex = this.textures.squareChipTexture();
   const splTex = this.textures.splinterTexture();
   for (let i = 0; i < limit; i++) {
    const p = game.particles[i];
    const alpha = Math.max(0, p.life / (p.maxLife ?? .7));
    if (p.feather) {
     const sp = this.gameplaySpritePool.acquire();
     sp.texture = this.textures.featherTexture(p.color);
     sp.anchor.set(12 / 24, 14 / 30);
     sp.position.set(p.x, p.y);
     sp.rotation = p.rotation;
     sp.setSize(24 * 0.7, 30 * 0.7);
     sp.alpha = alpha;
     sp.tint = 0xffffff;
    } else if (p.chip) {
     const col = new Color(p.color).toNumber();
     if (p.splinter) {
      this.gameplaySplinterLayer.emit(splTex, p.x, p.y, ((p.size * 0.7) / 16), ((p.size * 3.2) / 32), p.rotation, alpha, col, 0.5, 0.5);
     } else {
      this.gameplayChipLayer.emit(chipTex, p.x, p.y, p.size / 16, (p.size * 0.5) / 8, p.rotation, alpha, col, 0.5, 0.5);
     }
    } else if (p.seed) {
     const sp = this.gameplaySpritePool.acquire();
     sp.texture = this.textures.seedTexture(p.color || '#a0582c');
     const sc = (p.size || 6.5) / 7;
     sp.anchor.set(0.5);
     sp.position.set(p.x, p.y);
     sp.rotation = p.rotation;
     sp.setSize(36 * sc, 48 * sc);
     sp.alpha = alpha;
     sp.tint = 0xffffff;
    } else if (p.puff) {
     const sc = 1 + (1 - p.life / (p.maxLife ?? .28)) * 1.6;
     const rx = Math.max(.1, (p.size || 4) * sc);
     const col = new Color(p.color);
     this.gameplayPuffLayer.emit(discTex, p.x, p.y, (rx * 2) / 16, (rx * 1.4) / 16, 0, alpha * col.alpha, col.toNumber(), 0.5, 0.5);
    } else if (p.spark) {
     const sz = Math.max(.1, p.size || 2);
     const col = new Color(p.color);
     this.gameplayPuffLayer.emit(discTex, p.x, p.y, (sz * 2) / 16, (sz * 2) / 16, 0, alpha * col.alpha, col.toNumber(), 0.5, 0.5);
    } else {
     const sp = this.gameplaySpritePool.acquire();
     sp.texture = this.textures.leafTexture(p.color, p.color, 8);
     sp.anchor.set(0.5);
     sp.position.set(p.x, p.y);
     sp.rotation = p.life * 5;
     sp.setSize(sp.texture.width, sp.texture.height);
     sp.alpha = alpha;
     sp.tint = 0xffffff;
    }
   }
  }
  this.actorWeatherSink.worldMode = true;
  animalWeather.draw(this.actorWeatherSink);
  if (probe && probe.deep) probe.end('render.particles', partAt, { count: game.particles.length });

  // Popups
  for (let i = 0; i < game.popups.length; i++) {
   const p = game.popups[i];
   const container = this.popupsPool.acquire();
   positionTextPair(container._pair, p.text, p.x, p.y, 18, p.gold ? '#ffe392' : '#f1ffd4', '#254a35', 'center', 'middle', Math.min(1, p.life * 3));
  }

  // Foreground weather + illumination + warnings + victory leaves
  if (rain > 0 && !reduced) {
   drawForegroundRain(this.rainSink, width, height, sceneTime, rain, reduced, low, storm, wind, game.speed || 250, weatherMotion);
  }
  if (winter > .01) {
   drawSnowfall(this.snowSink, width, height, sceneTime, winter, reduced, low, wind, true, weatherMotion);
  }
  const fgFlash = lightningFlashStrength(sceneTime, storm, reduced);
  if (fgFlash > 0) {
   this.fgLightningGfx.visible = true;
   this.fgLightningGfx.clear().rect(0, 0, width, height).fill({ color: '#d9eaff', alpha: Math.min(.66, fgFlash * .56) });
  }

  const { boxes } = flightWarnings(game, view, reduced, shakeX, shakeY);
  for (const box of boxes) {
   const slot = this.warningsPool.acquire()._slot;
   slot.container.position.set(box.x, box.y);
   const bk = `${box.w}:${box.h}`;
   if (slot._renderedKey !== bk) {
    slot._renderedKey = bk;
    slot.box.clear().roundRect(0, 0, box.w, box.h, 8).fill('#fff4db').stroke({ color: '#70513d', width: 1.2 });
   }
   if (box.type === 'snake') {
    const s = box.entity.snake;
    const label = s.phase === 'striking' ? snakeAttack(s).label : s.phase === 'windup' ? snakeAttack(s).label + '…' : 'Cobra à frente';
    const norm = normalizeGlyphText(label);
    const lw = measureGlyphWidth(norm, 12 / 48);
    updateBitmapTextNode(slot.title, norm, 'ChauaNunito', 12, 0x49372c);
    slot.title.position.set(box.w / 2 - lw / 2, 18 + 4);
    slot.sub.visible = false;
   } else {
    const e = box.entity;
    const tLabel = e.attackKind && HAWK_ATTACKS[e.attackKind] ? HAWK_ATTACKS[e.attackKind].label.toUpperCase() : e.dive ? '↙ MERGULHO' : e.ascent ? '↖ SUBIDA' : '← TRAVESSIA';
    const sLabel = e.warning > 0 ? `Gavião · ${Math.max(1, Math.ceil(e.warning))}s` : e.attackKind ? 'Ataque anunciado' : 'Em aproximação';
    const normT = normalizeGlyphText(tLabel), normS = normalizeGlyphText(sLabel);
    updateBitmapTextNode(slot.title, normT, 'ChauaNunito', 12, 0x49372c);
    slot.title.position.set(box.w / 2 - measureGlyphWidth(normT, 12 / 48) / 2, 15 + 4);
    slot.sub.visible = true;
    updateBitmapTextNode(slot.sub, normS, 'ChauaNunito', 11, 0x49372c);
    slot.sub.position.set(box.w / 2 - measureGlyphWidth(normS, 11 / 48) / 2, 30 + 11 * 16 / 48);
   }
  }

  if (game.state === 'ended' && game.won) {
   const count = low ? 12 : 32;
   const t = reduced ? 0 : visualTime * 25;
   for (let i = 0; i < count; i++) {
    const size = 5 + i % 4;
    const light = i % 3 ? '#b8cc6d' : '#f4c967', dark = i % 3 ? '#79a05b' : '#d49c47';
    const tex = this.textures.leafTexture(light, dark, size);
    const sp = this.victoryLeavesPool.acquire();
    sp.texture = tex;
    sp.anchor.set(0.5);
    sp.position.set((i * 151.7) % width, (i * 79 + t) % height);
    sp.rotation = i + (reduced ? 0 : visualTime * .3);
    sp.setSize(tex.width, tex.height);
    sp.alpha = 1;
   }
  }

  this.finishFrame();
 }

 drawObstacle(pairView, e, game, reduced, renderBounds, low, winterDisplayStage, animalWeather) {
  const time = game.sceneTime ?? game.elapsed;
  const variant = (e.id ?? 0) % 3;
  const x = e.x + 29;
  const wind = reduced ? 0 : (renderBounds?.wind ?? journeyWind(game, game.mode, game.tutorial));
  const rain = game.surfaceWeather?.wet ?? (renderBounds?.rain ?? journeyRain(game, game.tutorial));
  const snow = surfaceSnow(game);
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
    this.renderVariantSide(sideView, winterDisplayStage, {
     x, y, upper, kind: e.fragileKind, breakAge: broken ? e.breakFx.age : undefined, snow, rain, visibleReach
    });
    if (!broken && snow > .15) drawSnowContact(this.snowSink, x, upper ? y + 4 : y - 18, snow, time, e.id || 0, reduced, low, upper);
    continue;
   }
   if (broken) { sideView.visible = false; continue; }
   const hit = game.hit;
   const lean = treeBend(time, wind, e.id ?? 0, hit && e.id !== undefined && hit.id === e.id && hit.side === side ? hit.age : null, reduced);
   if (e.decorSide === side) {
    this.renderVariantSide(sideView, winterDisplayStage, { x, y, upper, kind: e.decorKind, snow, rain, visibleReach, lean });
   } else {
    this.renderLivingSide(sideView, winterDisplayStage, {
     x, y, upper, width: TREE_WIDTH, length: visibleReach, variant: !upper && e.variant === 'branch' ? 3 : variant, snow, rain, lean
    });
   }
   if (snow > .15) drawSnowContact(this.snowSink, x, upper ? y + 4 : y - 18, snow, time, e.id || 0, reduced, low, upper);
   if (rain > .03 && !reduced) drawSurfaceRainImpacts(this.rainSink, x, upper ? y + 3 : y - 3, rain, time, e.id || 0, low, reduced);
   if (!upper && e.snake) this.drawSnake(this.snakePool.acquire(), e, reduced, snow, time, low, winter, animalWeather);
  }
 }

 drawSnake(sp, wood, reduced, snow, time, low, cold, animalWeather) {
  if (!isSnakeA2Ready()) throw new Error('Cobra A2 ainda não carregada.');
  const s = wood.snake, place = snakePlacement(wood);
  const pose = snakeA2Pose(s, reduced);
  if (!pose) { sp.visible = false; return; }
  const factor = place.factor * snakeA2ArtScale(pose);
  const image = snakeA2Images.get(pose.key);
  if (!image) throw new Error(`Sprite A2 ausente: ${pose.key}`);
  const { cell, anchorX, anchorY } = SNAKE_A2_GRID;
  const [sx, sy] = SNAKE_SHEET_DEFS[pose.key].frames[pose.frame].rect;
  const flip = snakeA2NeedsMirror(pose);
  sp.texture = this.textures.frame(image, sx, sy, cell, cell);
  sp.position.set(place.x, place.y);
  sp.anchor.set(anchorX / cell, anchorY / cell);
  sp.setSize(cell * factor, cell * factor);
  sp.scale.x = (flip ? -place.facing : place.facing) * Math.abs(sp.scale.x);
  const activePhase = s.phase === 'striking' ? 1 : s.phase === 'windup' ? .70 : s.phase === 'recovering' ? .48 : (s.retreat ? .90 : 0);
  this.setActorTransform(place.x, place.y, 0, place.facing, 1);
  this.actorWeatherSink.worldMode = false;
  animalWeather?.actor(this.actorWeatherSink, {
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
    this.emitBreath(place.x + place.facing * mouthX, place.y + mouthY, breath.strength, breath.time, breath.period, breath.duration, -1, breath.speedX, breath.liftY, breath.puffs, breath.sizeMultiplier);
   }
  }
 }

 drawHawk(slot, e, time, reduced, snow, rain, low, cold, animalWeather) {
  if (!images.has('hawk-atlas')) { slot.holder.visible = false; return; }
  const angle = hawkAngle(e);
  const clip = hawkAnimation(e, time, reduced);
  const cAngle = e.retreat ? 0 : angle;
  const pres = hawkPresentation(e, time, reduced, this.hawkPresScratch);
  const action = pres.action;
  slot.holder.position.set(e.x, e.y + pres.offsetY);
  slot.holder.rotation = cAngle + pres.angle;
  slot.orbitStars.visible = false;

  if (action) {
   const sheetImg = actionSheets.get(action.sheet);
   const def = ACTION_SHEET_DEFS[action.sheet];
   if (!sheetImg || !def) throw new Error(`Required action atlas is not ready: ${action.sheet}`);
   const active = (action.blend ?? 0) < .5 ? action.frame : (action.next ?? action.frame);
   const idx = Math.min(def.frames.length - 1, Math.max(0, Math.floor(active)));
   const [sx, sy] = def.frames[idx].rect;
   this.drawActorFrames(slot.pair, sheetImg, [sx, sy, def.cell, def.cell], null, 0, -HAWK_ART.size / 2, -HAWK_ART.size / 2, HAWK_ART.size, HAWK_ART.size);
  } else {
   const atlas = images.get('hawk-atlas');
   const data = SPRITES.hawk;
   const fA = data.frames[clip.frame], fB = data.frames[clip.next];
   const k = HAWK_ART.atlasScale;
   this.drawActorFrames(slot.pair, atlas, fA.rect, fB.rect, clip.blend, -fA.anchor[0] * k, -fA.anchor[1] * k, fA.rect[2] * k, fA.rect[3] * k);
   if (e.retreat && !reduced) {
    slot.orbitStars.visible = true;
    slot.orbitStars.clear();
    this.drawOrbitingStars(slot.orbitStars, -35, -60, 110, time);
   }
  }

  this.setActorTransform(e.x, e.y + pres.offsetY, cAngle + pres.angle, 1, 1);
  this.actorWeatherSink.worldMode = false;
  animalWeather?.actor(this.actorWeatherSink, {
   id: `hawk:${e.id}`,
   pose: action
    ? { sheet: action.sheet, frame: (action.blend ?? 0) < .5 ? action.frame : (action.next ?? action.frame), rect: [-HAWK_ART.size / 2, -HAWK_ART.size / 2, HAWK_ART.size, HAWK_ART.size] }
    : { sheet: 'hawk', frame: clip.blend < .5 ? clip.frame : clip.next, rect: [-192 * HAWK_ART.atlasScale, -192 * HAWK_ART.atlasScale, 384 * HAWK_ART.atlasScale, 384 * HAWK_ART.atlasScale] },
   moving: !!e.dive || !!action && action.frame >= 2 && action.frame <= 4,
   hidden: !!e.retreat || e.warning > 0
  });
  if (cold > .18 && !e.retreat && !(e.warning > 0)) {
   const breath = winterBreathSettings('hawk', cold, time, { low, reduced, activity: e.dive ? .75 : 0, seed: e.id || 0 });
   if (breath) {
    const rot = cAngle + pres.angle;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const lx = -86, ly = 14;
    this.emitBreath(e.x + cos * lx - sin * ly, e.y + pres.offsetY + sin * lx + cos * ly, breath.strength, breath.time, breath.period, breath.duration, -1, breath.speedX, breath.liftY, breath.puffs, breath.sizeMultiplier);
   }
  }
 }

 drawPickup(e, time, reduced, low, snow, wet) {
  const pose = pickupPose(e, time, reduced, this.pickupPoseScratch);
  const { float, pulse, angle: pickupAngle } = pose;
  const glow = this.pickupGlowPool.acquire();
  if (e.kind === 'fruit') {
   const food = FOODS[e.variety];
   const atlas = images.get('runtime-foods-0');
   if (!food || !atlas) throw new Error('Required food atlas is unavailable');
   glow.texture = this.textures.radialGradient('fruit-glow', [[0, '#ffffffaa'], [0.5, '#f4d87c44'], [1, '#ffffff00']], 128, 4 / 28);
   glow.position.set(e.x - 28 * pulse, e.y + (float - 28) * pulse);
   glow.setSize(56 * pulse, 56 * pulse);
   glow.alpha = 1;

   const frame = reduced ? 0 : Math.floor(Math.max(0, time) * 7 + e.id) % 4;
   const rect = RUNTIME_ART.foods.frames[food.slot][frame];
   const mesh = this.wetFruitPool.acquire();
   const tex = this.textures.entry(atlas).full;
   const frost = snow > 0 ? 1 : 0;
   const wetness = frost > 0 ? 0 : Math.min(1, Math.max(0, wet));
   mesh.setFrame(tex, rect, wetness, frost);
   mesh.position.set(e.x - 30 * pulse, e.y + (float - 30) * pulse);
   mesh.scale.set(60 * pulse, 60 * pulse);
   mesh.alpha = 1;

   if (!reduced && !low) {
    const sa = time * 2.5 + e.id * 1.5;
    const sp = this.pickupSparklePool.acquire();
    sp.texture = this.textures.miniSparkleTexture();
    sp.anchor.set(0.5);
    sp.position.set(e.x + Math.cos(sa) * 22 * pulse, e.y + (Math.sin(sa) * 16 + float) * pulse);
    sp.setSize(9 * pulse, 9 * pulse);
    sp.rotation = time * 5;
   }
  } else if (e.kind === 'pepper') {
   glow.texture = this.textures.radialGradient('pepper-glow', [[0, '#ff5233bb'], [0.6, '#ff803355'], [1, '#ffffff00']], 128, 4 / 36);
   glow.position.set(e.x - 36 * pulse, e.y - 36 * pulse);
   glow.setSize(72 * pulse, 72 * pulse);
   glow.alpha = 1;
   const item = this.pickupItemPool.acquire();
   item.texture = this.textures.pepperTexture();
   item.anchor.set(0.5);
   item.position.set(e.x, e.y + float * pulse);
   item.rotation = pickupAngle;
   item.setSize(48 * pulse, 56 * pulse);
  } else {
   const gold = e.kind === 'feather';
   glow.texture = this.textures.radialGradient(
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
    const item = this.pickupItemPool.acquire();
    item.texture = this.textures.entry(image).full;
    item.anchor.set(0.5);
    item.position.set(e.x, e.y + float * pulse);
    item.rotation = 0;
    item.setSize(image.naturalWidth * f * pulse, image.naturalHeight * f * pulse);
   }
   if (!reduced && !low) {
    const sa = time * 2.8 + e.id * 2;
    const sparkTex = this.textures.miniSparkleTexture();
    const s1 = this.pickupSparklePool.acquire();
    s1.texture = sparkTex; s1.anchor.set(0.5);
    s1.position.set(e.x + Math.cos(sa) * 28 * pulse, e.y + (Math.sin(sa) * 20 + float) * pulse);
    s1.setSize((gold ? 4.5 : 3.5) * 3 * pulse, (gold ? 4.5 : 3.5) * 3 * pulse);
    s1.rotation = time * 6;
    const s2 = this.pickupSparklePool.acquire();
    s2.texture = sparkTex; s2.anchor.set(0.5);
    s2.position.set(e.x + Math.cos(sa + Math.PI) * 24 * pulse, e.y + (Math.sin(sa + Math.PI) * 18 + float) * pulse);
    s2.setSize(9 * pulse, 9 * pulse);
    s2.rotation = time * 5 + 1;
   }
   if (gold) {
    const bt = this.pickupTextPool.acquire();
    const scale = 12 / 48;
    const tw = measureGlyphWidth('×2', scale);
    bt.position.set(e.x - (tw * pulse) / 2, e.y + (38 + 16 * scale) * pulse);
    bt.scale.set(pulse, pulse);
    updateBitmapTextNode(bt, '×2', 'ChauaNunito', 12, 0xfff4c2);
   }
  }
 }

 warmWinterStage(page) {
  const key = PRECOMPOSED_SNOW_COMPACT_STAGES ? winterStageKey(page) : winterCapKey(page);
  const image = images.get(key);
  if (!image) return false;
  this.streamSink.prepareImage(image,PRECOMPOSED_SNOW_COMPACT_STAGES?page:undefined);
  return true;
 }

 ensurePortraitNodes() {
  if (this.portraitRoot) return;
  this.portraitRoot = new Container();
  this.portraitHolder = new Container();
  this.portraitPair = createActorPair(this.portraitHolder);
  this.portraitBlinkHolder = new Container();
  this.portraitBlinkEye = new Sprite();
  this.portraitBlinkMask = new Graphics();
  this.portraitBlinkHolder.addChild(this.portraitBlinkEye, this.portraitBlinkMask);
  this.portraitBlinkHolder.mask = this.portraitBlinkMask;
  this.portraitFxGfx = new Graphics();
  this.portraitNotePair = createTextPair(18);
  this.portraitSparkle1 = new Sprite();
  this.portraitSparkle2 = new Sprite();
  this.portraitHolder.addChild(
   this.portraitBlinkHolder,
   this.portraitFxGfx,
   this.portraitNotePair.container,
   this.portraitSparkle1,
   this.portraitSparkle2
  );
  this.portraitRoot.addChild(this.portraitHolder);
 }

 renderPortrait(targetCanvas, props) {
  if (!targetCanvas || this.gpu.gl?.isContextLost()) return false;
  const width = targetCanvas.width, height = targetCanvas.height;
  if (!width || !height) return false;
  this.ensurePortraitNodes();
  if (!this.portraitTexture || this.portraitTexture.width !== width || this.portraitTexture.height !== height) {
   this.portraitTexture?.destroy(true);
   this.portraitTexture = RenderTexture.create({ width, height, resolution: 1, antialias: true });
  }
  this.portraitRoot.scale.set(width / 150, height / 105);
  this.drawBirdLayer(
   props,
   this.portraitPair,
   this.portraitHolder,
   this.portraitBlinkHolder,
   this.portraitBlinkEye,
   this.portraitBlinkMask,
   this.portraitFxGfx,
   this.portraitSparkle1,
   this.portraitSparkle2,
   this.portraitNotePair,
   WINTER_CAP_ART.stages,
   false
  );
  this.gpu.render({
   container: this.portraitRoot,
   target: this.portraitTexture,
   clear: true,
   clearColor: [0, 0, 0, 0]
  });
  const { pixels } = this.gpu.extract.pixels(this.portraitTexture);
  unpremultiplyAlpha(pixels);
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return false;
  const img = ctx.createImageData(width, height);
  img.data.set(pixels);
  ctx.putImageData(img, 0, 0);
  return true;
 }

 dispose() {
  for (const pool of this.trackedPools) pool.destroy();
  this.bgSnowLayer.destroy();
  this.seasonParticlesLayer.destroy();
  this.bgRainLayer.destroy();
  this.rainRipplesLayer.destroy();
  this.dustLayer.destroy();
  this.treeSnowContactsLayer.destroy();
  this.treeRainImpactsLayer.destroy();
  this.treeDripsLayer.destroy();
  this.actorSnowLayer.destroy();
  this.actorWaterLayer.destroy();
  this.breathLayer.destroy();
  this.gameplayPuffLayer.destroy();
  this.gameplayChipLayer.destroy();
  this.gameplaySplinterLayer.destroy();
  this.fgRainLayer.destroy();
  this.fgSnowLayer.destroy();
  this.wetFruitGeometry.destroy();
  this.portraitTexture?.destroy(true);
  this.portraitTexture = null;
  this.portraitRoot?.destroy({ children: true });
  this.portraitRoot = null;
  this.textures.destroy();
  this.root.destroy({ children: true });
 }
}
