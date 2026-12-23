// WebGL-only scene controller delegating all frame rendering to PixiStage.
import {WinterStageStream} from './winter-stream.mjs';
import {birdAnimation} from './animation.mjs';
import {parrotAction} from './action-states.mjs';
import {preloadActionSheets} from './action-sheets.mjs';
import {WINTER_CAP_ART} from './winter-cap-data.mjs';
import {PRECOMPOSED_SNOW_ACTIVE,PRECOMPOSED_SNOW_COMPACT_STAGES} from './precomposed-winter.mjs';
import {impactPose} from './motion.mjs';
import {SPRITES} from './sprite-data.mjs';
import {loadAssets,STREAM_WINTER_STAGES} from './assets.mjs';
import {yieldTaskSlice} from './image-loader.mjs';
import {preloadSnakeA2,SNAKE_SHEET_KEYS,snakeA2Images} from './snake-a2.mjs';
import {activeProbe} from './perf-hooks.mjs';
import {TreeDrips} from './weather-art.mjs';
import {WeatherMotion} from './weather-motion.mjs';
import {AnimalWeather} from './animal-weather.mjs';
import {canvasResolution,identicalCanvasBudgets} from './quality.mjs';
import {flightViewport} from './viewport.mjs';

// Authored bounds (left, top, right, bottom) of opaque bird body pixels per frame
// in public/parrot/animations/impact.webp (3x2 grid, 256px cells).
export const PARROT_IMPACT_BOUNDS=Object.freeze([
 [37,73,224,196],[31,32,231,197],[38,35,225,204],[41,40,213,196]
].map(box=>Object.freeze(box)));

export function woodContactPosition(game,progress=0,reduced=false){
 const rect=game.impactContact;
 if(!rect||!['impact','ended'].includes(game.state)||game.won)return {x:game.x,y:game.y};
 const pose=reduced?{x:0,y:0,angle:0}:impactPose(progress);
 const angle=game.angle+pose.angle,cos=Math.cos(angle),sin=Math.sin(angle);
 let maxX=-Infinity;
 const inspect=([left,top,right,bottom])=>{
  for(const x of [left,right])for(const y of [top,bottom]){
   const corner=x*cos-y*sin+pose.x;
   if(corner>maxX)maxX=corner;
  }
 };
 if(reduced){
  const clip=birdAnimation({wing:game.wing,defeated:true,impactProgress:progress,reduced});
  const factor=27.7027*1.04/SPRITES.chaua.landmarkWidth;
  for(const idx of new Set([clip.frame,clip.next])){
   const [x,y,w,h]=SPRITES.chaua.frames[idx].content;
   inspect([(x-192)*factor,(y-192)*factor,(x+w-192)*factor,(y+h-192)*factor]);
  }
 }else{
  const frame=parrotAction({defeated:true,impactProgress:progress})?.frame??3;
  const [x,y,right,bottom]=PARROT_IMPACT_BOUNDS[frame];
  const scale=154*1.04/256;
  inspect([(x-128)*scale,(y-128)*scale,(right-128)*scale,(bottom-128)*scale]);
 }
 return {x:Math.min(game.x,rect.x-maxX-2),y:game.y};
}

export function birdFoot(scale){
 const f=SPRITES.chaua.frames[12];
 return (f.content[1]+f.content[3]-5-f.anchor[1])*27.7027*scale/SPRITES.chaua.landmarkWidth;
}

export function homePerchLayout(width, height) {
 const mobile=width<=700, scale=mobile?1.65:Math.min(3.2,Math.max(1.7,width/390));
 const x=width*(mobile?.55:.745), y=mobile?height-238:height*.52;
 const size=115*scale*1.3;
 return {mobile,scale,x,y,size,trunkWidth:0,trunkX:width,joinX:x,joinY:y,rootX:width};
}

export class Renderer {
 constructor(canvas, context = null) {
  this.quality = 'high';
  this.resolution = 'high';
  this.decoration = 'high';
  this.automaticProfile = false;
  this.snakeWarmupEnabled = typeof location !== 'undefined' &&
   new URLSearchParams(location.search).get('snakeWarmup') === '1';
  this.snakeWarmupIndex = 0;
  this.canvas = canvas;
  this.c = context;
  this.pixiScene = null;
  this.flightBackend = 'pixi-webgl';
  this.flightBackendError = null;
  this.treeDrips = new TreeDrips();
  this.weatherMotion = new WeatherMotion();
  this.animalWeather = new AnimalWeather();
  this.cachedView = null;
  this.safeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  this.backdropKind = null;
  this.homeMobileLayout = false;
  this.homePreview = null;
  this.winterCapWarmupIndex = 0;
  this.winterStageStream=STREAM_WINTER_STAGES?new WinterStageStream():null;
  this.ready = null;
  this.assetStartupMs = null;
  this.initializeAssets();
  this.resize();
 }

 get wetFruitMode() {
  return 'shader';
 }

 get seasonalBackdropMode() {
  return 'atlas-direct';
 }

 get cameraTop() {
  return this.pixiScene?.stage?.cameraTop ?? 0;
 }

 sceneGraphReport() {
  return this.pixiScene?.sceneGraphReport?.() ?? this.c?.sceneGraphReport?.() ?? null;
 }

 initializeAssets() {
  const startedAt=typeof performance!=='undefined'?performance.now():0;
  this.winterCapWarmupIndex = 0;
  this.ready = Promise.all([loadAssets(),preloadSnakeA2(),preloadActionSheets()]).then(async () => {
   this.winterStageStream?.prepareInitial(this.pixiScene?.stage?.streamSink);
   this.pixiScene?.warmup?.();
   while (this.warmNextWinterCap()) {
    await yieldTaskSlice(0);
   }
   this.assetStartupMs=Math.round((typeof performance!=='undefined'?performance.now():0)-startedAt);
  });
  return this.ready;
 }

 warmNextWinterCap() {
  if(this.winterStageStream)return false;
  const count = PRECOMPOSED_SNOW_COMPACT_STAGES
   ? Math.max(0, (WINTER_CAP_ART.stagePages?.length || 1) - 1)
   : WINTER_CAP_ART.pages.length;
  if (!PRECOMPOSED_SNOW_ACTIVE || this.winterCapWarmupIndex >= count) return false;
  const page = this.winterCapWarmupIndex++;
  this.pixiScene?.warmWinterStage?.(PRECOMPOSED_SNOW_COMPACT_STAGES ? page + 1 : page);
  return true;
 }

 setQuality(level) {
  const next=level==='low'?'low':'high';
  this.automaticProfile=false;
  this.quality=next;
  this.setVisualProfile({resolution:next,decoration:next});
 }

 setAutomaticQuality(level) {
  const next=level==='low'?'low':'high';
  this.automaticProfile=true;
  this.quality=next;
  const dpr=typeof window!=='undefined'?window.devicePixelRatio:1;
  const noPixelGain=next==='low'&&identicalCanvasBudgets(this.w,this.h,dpr);
  this.setVisualProfile({resolution:next,decoration:noPixelGain?'low':'high'});
 }

 setVisualProfile({resolution=this.resolution,decoration=this.decoration}={}) {
  const nextResolution=resolution==='low'?'low':'high';
  this.decoration=decoration==='low'?'low':'high';
  if(this.resolution===nextResolution)return;
  this.resolution=nextResolution;this.resize();
 }

 getViewport() {
  const s = this.safeInsets;
  const cv = this.cachedView;
  if (cv && cv.w === this.w && cv.h === this.h &&
   cv.top === (s?.top || 0) && cv.right === (s?.right || 0) &&
   cv.bottom === (s?.bottom || 0) && cv.left === (s?.left || 0)) {
   return cv.view;
  }
  const view = flightViewport(this.w, this.h, s || undefined);
  this.cachedView = {
   w: this.w, h: this.h,
   top: s?.top || 0, right: s?.right || 0, bottom: s?.bottom || 0, left: s?.left || 0,
   view
  };
  return view;
 }

 selectBackdrop(kind) {
  this.backdropKind = kind;
 }

 releaseForestCaches() {}

 resetFlightPresentation() {
  this.winterStageStream?.resetFirstDraws();
  this.treeDrips = new TreeDrips();
  this.animalWeather = new AnimalWeather();
  this.weatherMotion = new WeatherMotion();
  if(this.pixiScene?.stage)this.pixiScene.stage.cameraTime=undefined;
 }

 resize() {
  const rect=this.canvas?.getBoundingClientRect?.()??{width:this.canvas?.width||960,height:this.canvas?.height||640};
  this.w=rect.width; this.h=rect.height;
  this.cachedView=null;
  const dpr=typeof window!=='undefined'?window.devicePixelRatio:1;
  if(this.automaticProfile && this.quality==='low')
   this.decoration=identicalCanvasBudgets(this.w,this.h,dpr)?'low':'high';
  const size=canvasResolution(this.w,this.h,dpr,this.resolution);
  this.dpr=size.dpr;
  if(this.canvas){
   if(this.canvas.width!==size.width)this.canvas.width=size.width;
   if(this.canvas.height!==size.height)this.canvas.height=size.height;
  }
  this.pixiScene?.resize?.(size.width,size.height);
 }

 home(time, reduced) {
  if (!this.pixiScene?.drawHome) return false;
  return this.pixiScene.drawHome(this.w, this.h, this.dpr, time, reduced, this);
 }

 game(game, reduced, visualTime = 0) {
  if (game.state === 'countdown' && this.snakeWarmupEnabled && this.snakeWarmupIndex < SNAKE_SHEET_KEYS.length) {
   const sheet = SNAKE_SHEET_KEYS[this.snakeWarmupIndex];
   const warmProbe = activeProbe, warmAt = warmProbe ? warmProbe.begin('snake.warmupMs') : 0;
   const sheetImage = snakeA2Images.get(sheet);
   const tex = sheetImage ? this.pixiScene?.stage?.textures?.entry(sheetImage) : null;
   if (tex) this.pixiScene?.gpu?.texture?.initSource?.(tex.source);
   const warmed = !!tex;
   if (warmProbe) warmProbe.end('snake.warmupMs', warmAt, { sheet, success: warmed });
   if (warmed) {
    this.snakeWarmupIndex++;
    if (warmProbe) warmProbe.event('snake-warmup', { sheet, gameSeconds: game.elapsed });
   }
  }
  if (!this.pixiScene?.drawGame) return false;
  return this.pixiScene.drawGame(game, this.w, this.h, this.dpr, reduced, visualTime, this);
 }
}
