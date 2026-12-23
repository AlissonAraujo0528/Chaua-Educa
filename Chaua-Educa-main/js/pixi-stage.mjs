// Dedicated native PixiJS v8 WebGL scene graph for home diorama and flight gameplay.
// Layers, particle batches, obstacle trees, pickups, actors, popups and warnings reside in
// persistent containers/pools so steady frames experience zero child additions or removals.
import {BitmapText, Container, Graphics, GraphicsPath, Matrix, MeshGeometry, Sprite, Texture, TilingSprite} from './vendor/pixi/pixi-8.6.6.mjs';
import {FixedNodePool, ParticlePoolLayer, PixiTextureBank, SeasonalAtlasLayer, SeasonalParallaxLayer, TreePairView, TreeSideView} from './pixi-layers.mjs';
import {dashPath, WetFruitMesh} from './pixi-paint.mjs';
import {HEIGHT} from './engine.mjs';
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
import {hawkStrikeFrame, hawkWindupPitch, ACTION_TIMINGS} from './action-states.mjs';
import {hawkPresentation} from './actor-placement.mjs';
import {hawkAnimation, refugeLandingPose} from './animation.mjs';
import {ARRIVAL_SECONDS} from './journey.mjs';
import {hawkAngle} from './collision.mjs';
import {predictedHawkY} from './animals.mjs';
import {HAWK_ART} from './hawk-geometry.mjs';
import {treeBend, winterAmount} from './living-motion.mjs';
import {pickupPose} from './pickup-geometry.mjs';
import {SNAKE_SHEET_DEFS} from './asset-manifest.mjs';
import {snakePlacement, snakeA2Pose, snakeA2ArtScale, snakeA2NeedsMirror, snakeA2HeadRect, SNAKE_A2_GRID, isSnakeA2Ready, snakeA2Images} from './snake-a2.mjs';
import {surfaceSnow} from './surface-weather.mjs';
import {TREE_CELL, TREE_CAP_Y, TREE_CORE_WIDTH, TREE_VARIANT_INDEX, TREE_SPLICES, resolveWinterCapArt, maybePrefetchFirstWinterStage, winterStageCacheMetrics} from './tree-art.mjs';
import {advanceFlightCamera, flightViewport, snakeWarningPosition, warningPosition} from './viewport.mjs';
import {journeyRain, journeyStorm, journeyWind, flightGust, journeyFog, lightningFlashStrength, drawForegroundRain, drawSurfaceRainImpacts} from './weather.mjs';
import {drawWater, TreeDrips} from './weather-art.mjs';
import {WeatherMotion} from './weather-motion.mjs';
import {AnimalWeather} from './animal-weather.mjs';
import {drawSnowfall, drawSnowContact, snowRevealHeight, winterBreathSettings} from './winter-vfx.mjs';
import {birdFoot, homePerchLayout, woodContactPosition} from './render.mjs';
import {packRgb, drawBackdrop, drawLegacyProceduralForest as drawLegacyForestBackdrop, drawForestLifeLayer as drawStageForestLifeLayer} from './pixi-backdrop.mjs';
import {colorInfo, measureGlyphWidth, updateBitmapTextNode, positionTextPair, createTextPair, createActorPair, drawActorFrames as drawStageActorFrames, emitStageBreath, drawBirdLayer as drawStageBirdLayer, drawSpiralEye as drawBirdSpiralEye, drawOrbitingStars as drawBirdOrbitingStars, drawSweatDrops as drawBirdSweatDrops, ensureStagePortraitNodes, renderStagePortrait} from './pixi-bird.mjs';

// Landing position measured on the illustrated branch.
const REFUGE_PERCH_X = .404, REFUGE_PERCH_Y = .369;
const REFUGE_TRUNK_SPLIT = .74;
// Positions are measured at the top edge of the two empty branch tips.
const FLOCK_PERCHES = Object.freeze([[.137,.342,1],[.885,.330,-1]]);
const FLOCK_WING_FRAMES = Object.freeze([12,11,10,11,12]);
const FLOCK_FOOT_ANCHORS = Object.freeze({10:[214,305],11:[181,287],12:[197,291]});

const TAU = Math.PI * 2;
const ROUTE_LINE_DASH = Object.freeze([4, 8]);
const WOOD_CRACK_SECONDS = .108;
const HAWK_LINE_DASH = Object.freeze([6, 8]);
const FEATHER_TRAIL_COLORS = Object.freeze(Array.from({ length: 8 }, (_, idx) => ({
 color: 0xffe16e,
 alpha: 0.8 - (idx + 1) * 0.08
})));
const RUNTIME_IMAGE_KEYS = Object.freeze({
 wet: ['runtime-wet-0', 'runtime-wet-1']
});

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

  this._viewScratch = { x: 0, y: 0, w: 0, h: 0, scale: 1, worldLeft: 0, worldTop: 0, worldWidth: 960, worldHeight: 640, portrait: false };
  this._trailsDirty = false;

  this.setupLayers();
  this.setupEmitterSinks();
 }

 setupLayers() {
  const root = this.root;
  this.skySprite = new Sprite();
  this.skySunGlow = new Sprite();
  root.addChild(this.skySprite, this.skySunGlow);

  this.parallaxLayer = new SeasonalParallaxLayer(root, this.textures);
  this.seasonalLayer = new SeasonalAtlasLayer(root, this.textures);
  this.legacyForestGfx = new Graphics();
  this.forestSprite = new Sprite();
  this.legacyStageGfx = new Sprite(Texture.WHITE);
  root.addChild(this.legacyForestGfx, this.forestSprite, this.legacyStageGfx);

  this.forestSunSprite = new Sprite();
  this.forestSunSprite.blendMode = 'screen';
  this.forestSunBeamsGfx = new Graphics();
  this.forestSunBeamsGfx.blendMode = 'screen';
  this.winterTintGfx = new Sprite(Texture.WHITE);
  this.forestMistSprite = new Sprite();
  root.addChild(this.forestSunSprite, this.forestSunBeamsGfx, this.winterTintGfx, this.forestMistSprite);

  this.bgSnowLayer = new ParticlePoolLayer(root);
  this.seasonParticlesLayer = new ParticlePoolLayer(root);
  this.fogSprite = new Sprite();
  this.bgRainWashSprite = new Sprite();
  root.addChild(this.fogSprite, this.bgRainWashSprite);
  this.bgRainLayer = new ParticlePoolLayer(root);
  this.rainRipplesLayer = new ParticlePoolLayer(root);
  this.lightningBgGfx = new Sprite(Texture.WHITE);
  this.lightningBoltSprite = new Sprite();
  root.addChild(this.lightningBgGfx, this.lightningBoltSprite);

  this.windGustContainer = new Container();
  root.addChild(this.windGustContainer);
  this.windGustPool = new FixedNodePool(this.windGustContainer, () => new Sprite(), 14);

  this.dustLayer = new ParticlePoolLayer(root);
  this.homeWashContainer = new Container();
  this.homeDesktopWash = new Sprite();
  this.homeMobileWashRect = new Sprite(Texture.WHITE);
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

  this.featherAuraSprite = new Sprite();
  this.trailsGfx = new Graphics();
  this.worldActorsInner.addChild(this.featherAuraSprite, this.trailsGfx);

  this.hawksContainer = new Container();
  this.worldActorsInner.addChild(this.hawksContainer);
  this.hawkPool = new FixedNodePool(this.hawksContainer, () => {
   const holder = new Container();
   const pair = createActorPair(holder);
   const orbitStars = new Graphics();
   holder.addChild(orbitStars);
   /** @type {any} */ (holder)._slot = { holder, pair, orbitStars };
   return holder;
  }, 8);

  this.pickupsContainer = new Container();
  this.worldActorsInner.addChild(this.pickupsContainer);
  this.pickupGlowPool = new FixedNodePool(this.pickupsContainer, () => new Sprite(), 56);
  this.fruitSpritePool = new FixedNodePool(this.pickupsContainer, () => new Sprite(), 48);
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

  this.refugeView = new Sprite();
  this.refugeTrunk = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.refugeFoliage = new Sprite();
  this.refugeFoliage.anchor.set(0.5, 1);
  this.refugeFlock = FLOCK_PERCHES.map(() => new Sprite());
  this.worldActorsInner.addChild(this.refugeTrunk, this.refugeView, this.refugeFoliage, ...this.refugeFlock);

  this.birdHolder = new Container();
  this.pepperTrail = new Sprite();
  this.pepperTrail.anchor.set(1,.5);
  this.pepperTrail.visible = false;
  this.birdHolder.addChild(this.pepperTrail);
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
   /** @type {any} */ (pair.container)._pair = pair;
   return pair.container;
  }, 16);

  this.fgRainLayer = new ParticlePoolLayer(root);
  this.fgSnowLayer = new ParticlePoolLayer(root);
  this.fgLightningGfx = new Sprite(Texture.WHITE);
  this.fgLightningGfx.blendMode = 'screen';
  this.vignetteSprite = new Sprite();
  this.vignetteSprite.visible = false;
  root.addChild(this.fgLightningGfx, this.vignetteSprite);

  this.victoryLeavesContainer = new Container();
  root.addChild(this.victoryLeavesContainer);
  this.victoryLeavesPool = new FixedNodePool(this.victoryLeavesContainer, () => new Sprite(), 32);

  this.warningContainer = new Container();
  root.addChild(this.warningContainer);
  this.warningPool = new FixedNodePool(this.warningContainer, () => {
   const holder = new Container();
   const badge = new Graphics();
   badge.circle(0, 0, 14).fill({ color: 0xb63a24, alpha: .92 }).stroke({ color: 0xfff8dc, width: 2.2 });
   const txt = new BitmapText({ text: '!', style: { fontFamily: 'ChauaNunito', fontSize: 19, fill: 0xfff9e2 } });
   txt.anchor.set(0.5);
   txt.position.set(0, 1);
   holder.addChild(badge, txt);
   /** @type {any} */ (holder)._badge = badge;
   return holder;
  }, 6);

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
  this.homeLeafC = new Sprite();
  this.homeLeafC.anchor.set(0.5, 1);
  this.homeForegroundContainer.addChild(this.homeRefugeView, this.homeLeafC, this.homeBirdHolder);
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
   this.fruitSpritePool,
   this.wetFruitPool,
   this.pickupItemPool,
   this.pickupSparklePool,
   this.pickupTextPool,
   this.gameplaySpritePool,
   this.popupsPool,
   this.victoryLeavesPool,
   this.warningPool
  ];
  this.seasonScratch = { from: 0, to: 0, mix: 1 };
  this.snakePoseScratch = { key: 'idle', frame: 0, state: 'watching' };
 }

 setupEmitterSinks() {
  const stage = this;
  this.snowSink = {
   isPixiSink: true,
   emitSnowFlake(cell, x, y, size, alpha, mode, rotation = 0) {
    const tex = stage.textures.snowCellFrame(cell);
    const layer = mode === true
     ? stage.fgSnowLayer
     : mode === 'contact'
      ? stage.treeSnowContactsLayer
      : mode === 'actor'
       ? stage.actorSnowLayer
       : stage.bgSnowLayer;
    const s = size / 16;
    layer.emit(tex, x, y, s, s, rotation, alpha, 0xffffff, 0.5, 0.5);
   }
  };

  this.seasonSink = {
   isPixiSink: true,
   emitSnowFlake(cell, x, y, size, alpha, mode, rotation = 0) {
    stage.snowSink.emitSnowFlake(cell, x, y, size, alpha, mode, rotation);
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
   emitVfx(kind, sx, sy, sw, sh, dx, dy, dw, dh, alpha, rotation = 0) {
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
     sp.anchor.set(.5);
     sp.position.set(dx+dw/2, dy+dh/2);
     sp.alpha = alpha;
     sp.tint = 0xffffff;
     sp.rotation = rotation;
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
  this.portraitTexture?.destroy(true);
  this.portraitTexture = null;
  this.textures.invalidateBaked();
  this._winterStageStream?.restore(this.streamSink);
  this._horizMaskKey = '';
  this._viewMaskKey = '';
  this._homeClipKey = '';
  this.warmup();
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
  this.textures.pepperTrailTexture();
  this.textures.woodFractureSheet();
  this.textures.radialGradient(
   'flight-vignette',
   [[0, 'rgba(10, 26, 18, 0)'], [0.62, 'rgba(10, 26, 18, 0.04)'], [1, 'rgba(10, 26, 18, 0.72)']],
   128, 0.25
  );
  for (const art of [actionSheets.get('hawk-strike'), actionSheets.get('parrot-bite'), images.get('flock-refuge'), images.get('refuge-foliage')]) {
   if (art) this.gpu.texture?.bind(this.textures.entry(art).full);
  }
  this.textures.leafTexture('#b0c16c', '#497e49', 75);
  this.textures.leafTexture('#a5b96b', '#47794b', 55);
  this.textures.leafTexture('#b8cc6d', '#b8cc6d', 8);
  this.textures.leafTexture('#f4c967', '#f4c967', 8);
  this.textures.leafTexture('#8ca85e', '#8ca85e', 8);
  this.textures.leafTexture('#d4a65e', '#d4a65e', 8);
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
  this.parallaxLayer.container.visible = false;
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
  this.treesContainer.tint = 0xffffff;
  this.snakesContainer.tint = 0xffffff;
  this.hawksContainer.tint = 0xffffff;
  this.birdHolder.tint = 0xffffff;
  this.featherAuraSprite.visible = false;
  this.trailsGfx.visible = false;
  this.shieldContainer.visible = false;
  this.refugeView.visible = false;
  this.refugeTrunk.visible = false;
  this.refugeFoliage.visible = false;
  this.refugeView.tint = 0xffffff;
  this.refugeTrunk.tint = 0xffffff;
  this.refugeFoliage.tint = 0xffffff;
  for (const bird of this.refugeFlock) bird.visible = false;
  this.birdHolder.visible = false;
  this.fgLightningGfx.visible = false;
  this.vignetteSprite.visible = false;
  this.homeForegroundContainer.visible = false;
  this.homeLeafA.visible = false;
  this.homeLeafB.visible = false;
  this.homeLeafC.visible = false;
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

 drawBackground(time, offset = 0, stage = 0, home = false, reduced = false, stageMix = 1, rain = 0, storm = 0, fog = 0, wind = 0, seasonDistance = null, rainSpeed = 250, weatherMotion = null, decoration = 'high', gust = 0) {
  return drawBackdrop(this, time, offset, stage, home, reduced, stageMix, rain, storm, fog, wind, seasonDistance, rainSpeed, weatherMotion, decoration, gust);
 }

 drawLegacyProceduralForest(g, w, h, offset, time, reduced, decoration) {
  return drawLegacyForestBackdrop(g, w, h, offset, time, reduced, decoration);
 }

 drawForestLifeLayer(w, h, time, distance, rain, reduced, low, storm) {
  return drawStageForestLifeLayer(this, w, h, time, distance, rain, reduced, low, storm);
 }

 drawActorFrames(pair, atlas, rectA, rectB, blend, destX, destY, destW, destH) {
  return drawStageActorFrames(this, pair, atlas, rectA, rectB, blend, destX, destY, destW, destH);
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
    sideView.snowMask.position.set(rx, ry);
    sideView.snowOverlay.texture = this.textures.frame(overlay, sx + cx, srcY, cw, srcH);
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

 renderVariantSide(sideView, winterDisplayStage, { x, y, upper, kind, breakAge = undefined, snow = 0, rain = 0, visibleReach = 1000, lean = 0 }) {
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
  const barkTex = this.variantBarkTexture(image, index);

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

   if (breakAge !== undefined && index < 2) {
    const frame=Math.min(2,Math.floor(breakAge/WOOD_CRACK_SECONDS*3));
    const atlas=this.textures.woodFractureSheet();
    sideView.crack.visible=true;
    sideView.crack.texture=this.textures.frame(atlas,frame*TREE_CELL,index*TREE_CELL+TREE_CAP_Y,TREE_CELL,splice-TREE_CAP_Y);
    sideView.crack.position.set(left,0);
    sideView.crack.setSize(TREE_CELL*scale,join);
   }
  } else {
   const elapsed = breakAge - WOOD_CRACK_SECONDS;
   sideView.alpha = Math.max(0, 1 - elapsed / .24);
   sideView.shardsGroup.visible = true;
   const capTex = preparedVariant && packed
    ? this.textures.frame(preparedVariant,packed[1],packed[2]+TREE_CAP_Y,TREE_CELL,splice-TREE_CAP_Y)
    : this.textures.frame(image,sx,sy+TREE_CAP_Y,TREE_CELL,splice-TREE_CAP_Y);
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
  return emitStageBreath(this, x, y, snow, time, period, duration, dirX, speedX, liftY, puffs, sizeMultiplier);
 }

 drawBirdLayer(props, pair, holder, blinkHolder, blinkEye, blinkMask, fxGfx, sparkle1, sparkle2, notePair, winterDisplayStage, forHome = false) {
  return drawStageBirdLayer(this, props, pair, holder, blinkHolder, blinkEye, blinkMask, fxGfx, sparkle1, sparkle2, notePair, winterDisplayStage, forHome);
 }

 drawSpiralEye(g, ex, ey, r, t) {
  return drawBirdSpiralEye(g, ex, ey, r, t);
 }

 drawOrbitingStars(g, hx, hy, size, t) {
  return drawBirdOrbitingStars(g, hx, hy, size, t);
 }

 drawSweatDrops(g, hx, hy, size, t, stationary = false) {
  return drawBirdSweatDrops(g, hx, hy, size, t, stationary);
 }

 renderHome(width, height, dpr, time, reduced, options = {}) {
  this.beginFrame(width, height, dpr);
  const mobile = width <= 700;
  this.drawBackground(time, 0, 0, !mobile, reduced, 1, 0, 0, 0, 0, null, 250, null, options.decoration || 'high');
  if (mobile) {
   this.homeWashContainer.visible = true;
   this.homeDesktopWash.visible = false;
   this.homeMobileWashRect.visible = true;
   this.homeMobileWashRect.position.set(0, 0);
   this.homeMobileWashRect.setSize(width, height * .5);
   this.homeMobileWashRect.tint = 0xf0f1da;
   this.homeMobileWashRect.alpha = 1;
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
    const branchTopY = support - 4 - (perch[1] - f.anchor[1]) * s;
    this.renderLivingSide(this.homeRefugeView, undefined, {
     x: footX - (perch[0] - f.anchor[0]) * s,
     y: branchTopY,
     width: scale * 95,
     length: 900,
     variant: 3
    });
    const bushImg = images.get('refuge-foliage');
    if (bushImg && !mobile) {
     this.homeLeafC.visible = true;
     this.homeLeafC.texture = this.textures.entry(bushImg).full;
     this.homeLeafC.position.set(footX - scale * 14, Math.max(branchTopY + 150 * scale, height - y - 16));
     this.homeLeafC.setSize(220 * scale * .75, 110 * scale * .75);
     this.homeLeafC.rotation = reduced ? 0 : Math.sin(time * 1.6) * .025;
    }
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
  const gust = flightGust(game.distance,game.mode,game.tutorial);
  const weatherMotion = (options.weatherMotion || this.weatherMotion).advance(sceneTime, {
   wind, storm, gust, speed: game.speed || 250, seed: `${game.seed}:${game.tutorial ? 'training' : 'flight'}`
  });

  const bgAt = probe ? probe.begin('render.background') : 0;
  this.drawBackground(
   sceneTime, game.distance, game.stage, false, reduced,
   reduced ? 1 : Math.min(1, game.stageAge / 4),
   rain, storm, fog, wind, game, game.speed || 250, weatherMotion, decoration, gust
  );
  if (probe) probe.end('render.background', bgAt);

  const flash = lightningFlashStrength(sceneTime, storm, reduced);
  const wScale = 1 - storm * .20 + flash * .28 - (game.stage === 2 ? .05 : 0);
  const worldTint = packRgb(
   wScale * (1 - winter * .07 - storm * .05),
   wScale * (1 - winter * .02),
   wScale + winter * .07 + flash * .12
  );
  this.treesContainer.tint = worldTint;
  this.snakesContainer.tint = worldTint;
  this.hawksContainer.tint = worldTint;
  this.birdHolder.tint = worldTint;

  const baseView = options.getViewport?.() ?? flightViewport(width, height, options.safeInsets);
  const resetCamera = !Number.isFinite(this.cameraTime) || sceneTime < this.cameraTime;
  this.cameraTop = advanceFlightCamera(baseView, game.y, resetCamera ? undefined : this.cameraTop, sceneTime - (this.cameraTime ?? sceneTime), reduced);
  this.cameraTime = sceneTime;
  const view = this._viewScratch;
  Object.assign(view, baseView);
  view.worldTop = this.cameraTop;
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
  renderBounds.winter = winter; renderBounds.wind = wind;
  renderBounds.gust = gust; renderBounds.rain = rain; renderBounds.snow = snow;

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

  // Player pose & landing trajectory resolved once so trails, aura, shield and bird share one anchor.
  const isDefeated = (game.state === 'ended' && !game.won) || game.state === 'impact';
  const impactProg = game.state === 'impact'
   ? Math.max(0, Math.min(1, (ACTION_TIMINGS.parrotImpact - (game.impactRemaining || 0)) / ACTION_TIMINGS.parrotRecoil))
   : (game.state === 'ended' && !game.won ? 1 : 0);
  const contact = woodContactPosition(game, impactProg, reduced);
  const arrival = game.arrival && game.refuge && !game.won ? game.arrival : null;
  const landing = arrival
   ? refugeLandingPose(arrival.age / ARRIVAL_SECONDS, arrival.fromY, game.x - arrival.offset, game.refuge, reduced)
   : null;
  const birdPoseX = landing?.x ?? contact.x;
  const birdPoseY = landing?.y ?? contact.y;

  // Player trails & power fades
  const trailsGfx = this.trailsGfx;
  if (this._trailsDirty) trailsGfx.clear();
  let hasTrails = false;
  if (game.feather > 0) {
   const rem = Math.min(1, game.feather / 3);
   const r = (66 + 18 * rem) * (reduced ? 1 : 1 + Math.sin(game.elapsed * 3) * 0.06);
   this.featherAuraSprite.visible = true;
   this.featherAuraSprite.texture = this.textures.radialGradient(
    'chaua-feather-aura',
    [[0, 'rgba(255, 235, 140, 0.45)'], [0.65, 'rgba(255, 205, 60, 0.28)'], [1, 'rgba(255, 216, 80, 0)']],
    128, 16 / 84
   );
   this.featherAuraSprite.position.set(birdPoseX - r, birdPoseY - r);
   this.featherAuraSprite.setSize(r * 2, r * 2);
   this.featherAuraSprite.alpha = 0.5 + 0.5 * rem;
   if (!reduced) {
    hasTrails = true;
    const baseAlpha = 0.5 + 0.5 * rem;
    for (let i = 1; i < 9; i++) {
     const fc = FEATHER_TRAIL_COLORS[i - 1];
     trailsGfx.ellipse(birdPoseX - i * 11, birdPoseY + Math.sin(game.elapsed * 7 - i) * 8, 4 * (1 - i / 10), 4)
      .fill({ color: fc.color, alpha: fc.alpha * baseAlpha });
    }
   }
  }
  if (game.featherFade > 0 && !reduced) {
   hasTrails = true;
   const alpha=game.featherFade/ACTION_TIMINGS.featherFade;
   const spread=30+32*(1-alpha);
   for(let i=0;i<6;i++){
    const angle=i*TAU/6;
    trailsGfx.circle(birdPoseX+Math.cos(angle)*spread,birdPoseY+Math.sin(angle)*spread,2+alpha)
     .fill({color:'#ebd586',alpha:alpha*.8});
   }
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
     const hit=game.state==='impact'&&game.endCause==='hawk'&&game.hit?.id===e.id;
     const strike=hit?(game.hit.age<.22?2:3):
      game.state==='playing'?hawkStrikeFrame(e,game.x):null;
     this.drawHawk(this.hawkPool.acquire()._slot, e, reduced ? 0 : sceneTime, reduced, snow, rain, low, winter, animalWeather,strike,game.x);
    }
   } else if (!e.collected && drawSprite) {
    this.drawPickup(e, game.elapsed, reduced, low, snow, wet);
   }
  }
  trailsGfx.visible = hasTrails;
  this._trailsDirty = hasTrails;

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
   this.shieldAuraSprite.position.set(birdPoseX - auraR, birdPoseY - auraR);
   this.shieldAuraSprite.setSize(auraR * 2, auraR * 2);
   this.shieldSolidRing.texture = this.textures.shieldRingTexture();
   this.shieldSolidRing.position.set(birdPoseX - 72, birdPoseY - 72);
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
     sp.position.set(birdPoseX + Math.cos(a) * r, birdPoseY + Math.sin(a) * r);
     sp.rotation = a + Math.PI / 2;
     sp.setSize(fw, fh);
    }
   } else {
    for (const sp of this.shieldLeaves) sp.visible = false;
    this.shieldDashedRing.visible = true;
    this.shieldDashedRing.texture = this.textures.shieldDashedRingTexture();
    this.shieldDashedRing.position.set(birdPoseX - 54, birdPoseY - 54);
    this.shieldDashedRing.setSize(108, 108);
   }
  }
  if (probe && probe.deep && auraAt) probe.end('render.shieldAura', auraAt, { active: !!(game.shield || game.invincible > 0) });

  if (game.refuge) this.drawRefuge(
   game.refuge, view.portrait, view.worldTop + view.worldHeight,
   reduced ? 0 : (game.arrival?.age ?? 0) / ARRIVAL_SECONDS,
   { sceneTime, snow, rain, wind, reduced, low, worldTint }
  );

  // Player Chaua
  const birdAt = probe && probe.deep ? probe.begin('render.bird') : 0;
  this.drawBirdLayer({
   x: birdPoseX, y: birdPoseY, scale: 1.04,
   perched: (game.state === 'ended' && game.won) || landing?.progress === 1,
   cold: winter, angle: landing?.angle ?? game.angle, wing: reduced ? .2 : game.wing,
   time: (game.state === 'impact' || (game.state === 'ended' && game.won)) ? visualTime : sceneTime,
   landing: landing && landing.progress < 1 ? landing.progress : null,
   reaction: landing ? 0 : game.collectPulse, flapImpulse: game.flapImpulse || 0, vy: game.vy || 0, reduced,
   shieldHitAge: game.hit && game.invincible > 0 ? game.hit.age : null,
   defeated: isDefeated, impactProgress: impactProg, turbo: (game.pepper || 0) > 0, pepperFade: game.pepperFade,
   stamina: game.stamina !== undefined ? game.stamina : 1, won: (game.state === 'ended' && game.won) || landing?.progress === 1,
   snow, rain, low, weather: animalWeather
  }, this.birdPair, this.birdHolder, this.birdBlinkHolder, this.birdBlinkEye, this.birdBlinkMask,
   this.birdFxGfx, this.birdReactionSp1, this.birdReactionSp2, this.birdReactionNote, winterDisplayStage, false);
  if (probe && probe.deep) probe.end('render.bird', birdAt);

  // Gameplay particles & AnimalWeather
  const partAt = probe && probe.deep ? probe.begin('render.particles') : 0;
  this.actorWeatherSink.worldMode = true;
  if (!reduced && game.particles.length) {
   const limit = low ? Math.min(32, game.particles.length) : game.particles.length;
   const discTex = this.textures.circleDiscTexture();
   const chipTex = this.textures.squareChipTexture();
   const splTex = this.textures.splinterTexture();
   for (let i = 0; i < limit; i++) {
    const p = game.particles[i];
    if(p.delay>0)continue;
    const alpha = Math.max(0, p.life / (p.maxLife ?? .7));
    if(p.shieldShard){
     this.gameplayChipLayer.emit(chipTex,p.x,p.y,p.size/16,.55,p.rotation+Math.PI/2,alpha,0xc3ed97,.5,.5);
    } else if(p.waterImpact){
     drawWater(this.actorWeatherSink,Math.min(7,Math.floor((1-alpha)*8)),p.x,p.y,p.size,alpha);
    } else if (p.feather) {
     const sp = this.gameplaySpritePool.acquire();
     sp.texture = this.textures.featherTexture(p.color);
     sp.anchor.set(12 / 24, 14 / 30);
     sp.position.set(p.x, p.y);
     sp.rotation = p.rotation;
     sp.setSize(24 * 0.7, 30 * 0.7);
     sp.alpha = alpha;
     sp.tint = 0xffffff;
    } else if (p.chip) {
     const col = colorInfo(p.color).rgb;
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
     const col = colorInfo(p.color);
     this.gameplayPuffLayer.emit(discTex, p.x, p.y, (rx * 2) / 16, (rx * 1.4) / 16, 0, alpha * col.alpha, col.rgb, 0.5, 0.5);
    } else if (p.spark) {
     const sz = Math.max(.1, p.size || 2);
     const col = colorInfo(p.color);
     this.gameplayPuffLayer.emit(discTex, p.x, p.y, (sz * 2) / 16, (sz * 2) / 16, 0, alpha * col.alpha, col.rgb, 0.5, 0.5);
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
   this.fgLightningGfx.position.set(0, 0);
   this.fgLightningGfx.setSize(width, height);
   this.fgLightningGfx.tint = 0xd9eaff;
   this.fgLightningGfx.alpha = Math.min(.66, fgFlash * .56);
  }
  if (!low) {
   const vignetteAlpha = Math.min(0.42, 0.14 + storm * 0.18 + winter * 0.08 + (game.stage === 3 ? 0.06 : 0));
   this.vignetteSprite.visible = true;
   this.vignetteSprite.texture = this.textures.radialGradient(
    'flight-vignette',
    [[0, 'rgba(10, 26, 18, 0)'], [0.62, 'rgba(10, 26, 18, 0.04)'], [1, 'rgba(10, 26, 18, 0.72)']],
    128, 0.25
   );
   this.vignetteSprite.position.set(0, 0);
   this.vignetteSprite.setSize(width, height);
   this.vignetteSprite.alpha = vignetteAlpha;
  }

  // Subtle edge & canopy attack badges while warnings remain active
  if (game.state === 'playing') {
   for (let i = 0; i < game.entities.length; i++) {
    const e = game.entities[i];
    if (e.kind === 'hawk' && e.warning > 0 && !e.harmless) {
     const wp = warningPosition(view, e.targetY ?? e.y, 28, 28);
     const badge = this.warningPool.acquire();
     badge.position.set(wp.x + 14, wp.y + 14);
     const sc = reduced ? 1 : .95 + .14 * Math.sin(sceneTime * 11);
     badge.scale.set(sc, sc);
     badge.alpha = e.targetLocked ? 1 : .82;
    } else if (e.kind === 'wood' && e.snake?.phase === 'warning' && e.x >= view.worldLeft + 40 && e.x <= view.worldLeft + view.worldWidth - 20) {
     const sp = snakeWarningPosition(view, e, 28);
     const badge = this.warningPool.acquire();
     badge.position.set(
      Math.max(view.x + 16, Math.min(view.x + view.w - 16, sp.x + 14)),
      Math.max(view.y + 16, Math.min(view.y + view.h - 16, sp.y + 14))
     );
     const sc = reduced ? 1 : .95 + .14 * Math.sin(sceneTime * 10);
     badge.scale.set(sc, sc);
     badge.alpha = .92;
    }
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
    this.renderVariantSide(sideView, winterDisplayStage, {
     x, y, upper, kind: e.fragileKind, breakAge: broken ? e.breakFx.age : undefined, snow, rain, visibleReach
    });
    if (!broken && snow > .15) drawSnowContact(this.snowSink, x, upper ? y + 4 : y - 2, snow, time, e.id || 0, reduced, low, upper, wind, renderBounds?.gust);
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
   if (snow > .15) drawSnowContact(this.snowSink, x, upper ? y + 4 : y - 2, snow, time, e.id || 0, reduced, low, upper, wind, renderBounds?.gust);
   if (rain > .03 && !reduced) drawSurfaceRainImpacts(this.rainSink, x, upper ? y + 3 : y - 3, rain, time, e.id || 0, low, reduced);
   if (!upper && e.snake) this.drawSnake(this.snakePool.acquire(), e, reduced, snow, time, low, winter, animalWeather, lean);
  }
 }

 drawSnake(sp, wood, reduced, snow, time, low, cold, animalWeather, trunkLean = 0) {
  if (!isSnakeA2Ready()) {
   if (!this._warnedSnake) { this._warnedSnake = true; console.warn('Cobra A2 ainda não carregada.'); }
   sp.visible = false; return;
  }
  const s = wood.snake, place = snakePlacement(wood);
  const pose = snakeA2Pose(s, reduced, this.snakePoseScratch);
  if (!pose) { sp.visible = false; return; }
  const factor = place.factor * snakeA2ArtScale(pose);
  const image = snakeA2Images.get(pose.key);
  if (!image) {
   if (!this._warnedSnakeKey) { this._warnedSnakeKey = true; console.warn(`Sprite A2 ausente: ${pose.key}`); }
   sp.visible = false; return;
  }
  const { cell, anchorX, anchorY } = SNAKE_A2_GRID;
  const [sx, sy] = SNAKE_SHEET_DEFS[pose.key].frames[pose.frame].rect;
  const flip = snakeA2NeedsMirror(pose);
  const leanOffset = trunkLean * (wood.bottom - place.y);
  sp.texture = this.textures.frame(image, sx, sy, cell, cell);
  sp.position.set(place.x + leanOffset, place.y);
  sp.anchor.set(anchorX / cell, anchorY / cell);
  sp.setSize(cell * factor, cell * factor);
  sp.scale.x = (flip ? -place.facing : place.facing) * Math.abs(sp.scale.x);
  const activePhase = s.phase === 'striking' ? 1 : s.phase === 'windup' ? .70 : s.phase === 'recovering' ? .48 : (s.retreat ? .90 : 0);
  this.setActorTransform(place.x + leanOffset, place.y, 0, place.facing, 1);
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

 drawRefuge(refuge, portrait, viewBottom = HEIGHT, landing = 0, weather = {}) {
  const art = images.get('flock-refuge');
  if (!art) return;
  const { sceneTime = 0, snow = 0, rain = 0, wind = 0, reduced = false, low = false, worldTint = 0xffffff } = weather;
  const width = portrait ? 455 : 500;
  const scale = width / art.width;
  const split = Math.round(art.height * REFUGE_TRUNK_SPLIT);
  const x = refuge.x - width * REFUGE_PERCH_X;
  const y = refuge.y + birdFoot(1.04) - art.height * scale * REFUGE_PERCH_Y;
  const trunkY = y + split * scale;
  const sprite = this.refugeView;
  sprite.texture = this.textures.frame(art, 0, 0, art.width, split);
  sprite.position.set(x, y);
  sprite.setSize(width, split * scale);
  sprite.tint = worldTint;
  sprite.visible = true;
  // Tile mirrored bark texture seamlessly below branches instead of stretching lower pixels.
  const trunk = this.refugeTrunk;
  const trunkH = Math.max((art.height - split) * scale, viewBottom + 40 - trunkY);
  const trunkTex = this.textures.mirroredTile(art, 'refuge-trunk', 0, split, art.width, art.height - split, false);
  trunk.texture = trunkTex;
  trunk.position.set(x, trunkY);
  trunk.width = art.width;
  trunk.height = Math.max(1, trunkH / scale);
  trunk.scale.set(scale, scale);
  trunk.tint = worldTint;
  trunk.visible = true;

  const foliage = images.get('refuge-foliage');
  if (foliage) {
   const shrub = this.refugeFoliage;
   shrub.texture = this.textures.entry(foliage).full;
   shrub.position.set(x + width * .60, viewBottom + 23);
   shrub.setSize(236, 118);
   shrub.rotation = reduced ? 0 : wind * .045 * Math.sin(sceneTime * 2.4);
   shrub.tint = worldTint;
   shrub.visible = true;
  }

  if (snow > .15) drawSnowContact(this.snowSink, refuge.x, refuge.y + 4, snow, sceneTime, 901, reduced, low, false, wind);
  if (rain > .03 && !reduced) drawSurfaceRainImpacts(this.rainSink, refuge.x, refuge.y + 4, rain, sceneTime, 901, low, reduced);

  const atlas = images.get('chaua-atlas');
  if (!atlas) return;
  const nod = Math.max(0,Math.min(1,(landing-.72)/.25));
  const wave = landing >= .80 ? Math.max(0,Math.min(1,(landing-.80)/.20)) : 0;
  const idleFlap = !reduced && landing > .15 && landing < .78 ? ((Math.sin(sceneTime * 5.2) > .78) ? 11 : 12) : 12;
  const waveFrame = FLOCK_WING_FRAMES[Math.min(FLOCK_WING_FRAMES.length-1,Math.floor(wave*FLOCK_WING_FRAMES.length))];
  for (let i=0;i<this.refugeFlock.length;i++){
   const [u,v,direction] = FLOCK_PERCHES[i];
   const bird = this.refugeFlock[i];
   const frameIndex = i===0 ? idleFlap : (wave > 0 ? waveFrame : 12);
   const frame = SPRITES.chaua.frames[frameIndex];
   const [footX,footY]=FLOCK_FOOT_ANCHORS[frameIndex];
   const [sx,sy,sw,sh] = frame.rect;
   bird.texture = this.textures.frame(atlas,sx,sy,sw,sh);
   bird.anchor.set(footX/sw,footY/sh);
   const bob = reduced ? 0 : Math.sin(sceneTime * 2.2 + i * 1.4) * 1.6;
   bird.position.set(x+width*u,y+art.height*scale*v + bob);
   bird.setSize(width*.24,width*.24);
   bird.scale.x = Math.abs(bird.scale.x)*direction;
   bird.rotation = i===0 ? (.22*Math.sin(Math.PI*nod)**2 + (reduced ? 0 : Math.sin(sceneTime * 1.7) * .025)) : 0;
   bird.tint = worldTint;
   bird.visible = true;
  }
 }

 drawHawk(slot, e, time, reduced, snow, rain, low, cold, animalWeather, strike = null, playerX = 220) {
  if (!images.has('hawk-atlas')) { slot.holder.visible = false; return; }
  const angle = hawkAngle(e);
  const clip = hawkAnimation(e,time,reduced);
  const cAngle = e.retreat ? 0 : angle;
  const pres = hawkPresentation(e, time, reduced, this.hawkPresScratch);
  const action = strike===null?pres.action:{sheet:'hawk-strike',frame:strike};
  slot.holder.position.set(e.x, e.y + pres.offsetY);
  slot.holder.rotation = cAngle + pres.angle + (strike === 0 && !reduced ? hawkWindupPitch(e,playerX) : 0);
  slot.orbitStars.visible = false;

  let drewAction = false;
  if (action) {
   const sheetImg = actionSheets.get(action.sheet);
   const def = ACTION_SHEET_DEFS[action.sheet];
   if (sheetImg && def) {
    const active = (action.blend ?? 0) < .5 ? action.frame : (action.next ?? action.frame);
    const idx = Math.min(def.frames.length - 1, Math.max(0, Math.floor(active)));
    const [sx, sy] = def.frames[idx].rect;
    this.drawActorFrames(slot.pair, sheetImg, [sx, sy, def.cell, def.cell], null, 0, -HAWK_ART.size / 2, -HAWK_ART.size / 2, HAWK_ART.size, HAWK_ART.size);
    drewAction = true;
   }
  }
  if (!drewAction) {
   const atlas = images.get('hawk-atlas');
   const data = SPRITES.hawk;
   const fA = data.frames[clip.frame], fB = data.frames[clip.next];
   const k = HAWK_ART.atlasScale;
   this.drawActorFrames(slot.pair, atlas, fA.rect, fB.rect, clip.blend, -fA.anchor[0] * k, -fA.anchor[1] * k, fA.rect[2] * k, fA.rect[3] * k);
  }
  if (e.retreat && (!reduced || e.dazed)) {
   slot.orbitStars.visible = true;
   slot.orbitStars.clear();
   this.drawOrbitingStars(slot.orbitStars, drewAction ? -24 : -35, drewAction ? -48 : -60, 110, reduced ? .2 : time);
  }

  this.setActorTransform(e.x, e.y + pres.offsetY, slot.holder.rotation, 1, 1);
  this.actorWeatherSink.worldMode = false;
  animalWeather?.actor(this.actorWeatherSink, {
   id: `hawk:${e.id}`,
   pose: action
    ? { sheet: action.sheet, frame: (action.blend ?? 0) < .5 ? action.frame : (action.next ?? action.frame), rect: [-HAWK_ART.size / 2, -HAWK_ART.size / 2, HAWK_ART.size, HAWK_ART.size] }
    : { sheet: 'hawk', frame: clip.blend < .5 ? clip.frame : clip.next, rect: [-192 * HAWK_ART.atlasScale, -192 * HAWK_ART.atlasScale, 384 * HAWK_ART.atlasScale, 384 * HAWK_ART.atlasScale] },
   moving: !!e.dive || !!action && action.frame >= 2 && action.frame <= 4,
   hidden: !!e.retreat || e.warning > 0 || strike!==null
  });
  if (cold > .18 && !e.retreat && !(e.warning > 0) && strike===null) {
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
   if (!food || !atlas) {
    if (!this._warnedFood) { this._warnedFood = true; console.warn('Required food atlas is unavailable'); }
    glow.visible = false; return;
   }
   glow.texture = this.textures.radialGradient('fruit-glow', [[0, '#ffffffaa'], [0.5, '#f4d87c44'], [1, '#ffffff00']], 128, 4 / 28);
   glow.position.set(e.x - 28 * pulse, e.y + (float - 28) * pulse);
   glow.setSize(56 * pulse, 56 * pulse);
   glow.alpha = 1;

   const frame = reduced ? 0 : Math.floor(Math.max(0, time) * 7 + e.id) % 4;
   const rect = RUNTIME_ART.foods.frames[food.slot][frame];
   const frost = Math.min(1, Math.max(0, snow));
   const wetness = frost > 0.005 ? 0 : Math.min(1, Math.max(0, wet));
   if (wetness <= 0.005 && frost <= 0.005) {
    const sp = this.fruitSpritePool.acquire();
    sp.texture = this.textures.frame(atlas, rect[0], rect[1], rect[2], rect[3]);
    sp.position.set(e.x - 30 * pulse, e.y + (float - 30) * pulse);
    sp.setSize(60 * pulse, 60 * pulse);
    sp.alpha = 1;
    sp.tint = 0xffffff;
   } else {
    const mesh = this.wetFruitPool.acquire();
    const tex = this.textures.entry(atlas).full;
    mesh.setFrame(tex, rect, wetness, frost);
    mesh.position.set(e.x - 30 * pulse, e.y + (float - 30) * pulse);
    mesh.scale.set(60 * pulse, 60 * pulse);
    mesh.alpha = 1;
   }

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
  ensureStagePortraitNodes(this, TreeSideView);
 }

 renderPortrait(targetCanvas, props) {
  return renderStagePortrait(this, targetCanvas, props, TreeSideView);
 }

 dispose() {
  for (const pool of this.trackedPools) {
   pool.items.length = 0;
  }
  for (const layer of this.particleLayers) {
   layer.resetTextures();
   layer.pool.length = 0;
  }
  this.wetFruitGeometry.destroy();
  this.portraitTexture?.destroy(true);
  this.portraitTexture = null;
  this.portraitRoot?.destroy({ children: true });
  this.portraitRoot = null;
  this.textures.destroy();
  this.root.destroy({ children: true });
 }
}
