import test from 'node:test';
import assert from 'node:assert/strict';
import {images} from '../Chaua-Educa-main/js/assets.mjs';
import {TREE_WIDTH} from '../Chaua-Educa-main/js/forest-geometry.mjs';
import {drawSnowfall,drawSnowContact,winterOverlayStages,snowRevealHeight} from '../Chaua-Educa-main/js/winter-vfx.mjs';
import {drawSeasonParticles} from '../Chaua-Educa-main/js/seasons.mjs';
import {winterAmount} from '../Chaua-Educa-main/js/living-motion.mjs';
import {journeyRain,getWeatherMode,setWeatherMode} from '../Chaua-Educa-main/js/weather.mjs';
import {climateReferenceSeconds} from '../Chaua-Educa-main/js/climate-progress.mjs';
import {winterStageKey} from '../Chaua-Educa-main/js/precomposed-winter.mjs';
import {createNodePixiStage,createPixiSink} from './helpers/pixi-node.mjs';

const at=(progress,mode='aventura',seed=104)=>({
 mode,seed,score:560,distance:28000,
 elapsed:climateReferenceSeconds(mode,seed)*progress,tutorial:null
});

test('snowfall emits layered deterministic Pixi flakes and respects reduced motion',()=>{
 const a=createPixiSink();drawSnowfall(a,390,844,26,.88,false,false,.45,false);
 const b=createPixiSink();drawSnowfall(b,390,844,26,.88,false,false,.45,false);
 assert.deepEqual(a.snowFlakes,b.snowFlakes,'snow must not jitter when the game is paused');
 assert.ok(a.snowFlakes.length>=40);
 const front=createPixiSink();drawSnowfall(front,390,844,26,.88,false,false,.45,true);
 assert.ok(front.snowFlakes.length>=3);
 assert.ok(front.snowFlakes.length<=11,'foreground flakes must stay within the visibility budget');
 const later=createPixiSink();drawSnowfall(later,390,844,27,.88,false,false,.45,true);
 assert.equal(new Set(front.snowFlakes.map(f=>f.cell)).size,3);
 assert.notEqual(front.snowFlakes[0].rotation,later.snowFlakes[0].rotation);
 const falls=front.snowFlakes.map((f,i)=>(later.snowFlakes[i].y-f.y+904)%904);
 assert.ok(falls.every(d=>d>=40&&d<=54),'foreground flakes should descend slowly');
 const low=createPixiSink();drawSnowfall(low,390,844,26,.88,false,true,.45,false);
 assert.ok(low.snowFlakes.length<a.snowFlakes.length);
 const reduced=createPixiSink();drawSnowfall(reduced,390,844,26,.88,true,false,.45,false);
 assert.equal(reduced.snowFlakes.length,0);
 const dry=createPixiSink();drawSnowfall(dry,390,844,26,0,false,false,.45,false);
 assert.equal(dry.snowFlakes.length,0);
});

test('winter completely replaces petal atlas, and full summer has no petal shower',()=>{
 const old=getWeatherMode();
 try{
  setWeatherMode('auto');
  const atlas={naturalWidth:256,naturalHeight:256};
  const winter=createPixiSink();drawSeasonParticles(winter,atlas,390,844,26,at(.85),false,false,.4);
  assert.ok(winter.snowFlakes.length>0);
  assert.equal(winter.seasonSprites.length,0,'petals appeared in winter');
  const manual=createPixiSink();setWeatherMode('winter');
  drawSeasonParticles(manual,null,390,844,26,at(.05),false,true,.4);
  assert.ok(manual.snowFlakes.length>0,'winter should not require a petal atlas');
  setWeatherMode('auto');
  const summer=createPixiSink();
  drawSeasonParticles(summer,atlas,390,844,26,at(.35),false,false,.4);
  assert.equal(summer.seasonSprites.length,0,'summer must not borrow autumn petals');
  const autumn=createPixiSink();
  drawSeasonParticles(autumn,atlas,390,844,26,at(.55),false,false,.4);
  assert.ok(autumn.seasonSprites.length>0,'autumn leaf atlas must remain');
  assert.equal(autumn.snowFlakes.length,0,'no snow should fall in autumn');
 }finally{setWeatherMode(old)}
});

test('weather blends snow in gradually and keeps it during late flight, independent of score',()=>{
 const old=getWeatherMode();
 try{
  setWeatherMode('auto');
  for(const mode of ['aventura','tranquilo']){
   for(const p of [.60,.64,.65,.675,.69,.72,.74,.85,1]){
    const game=at(p,mode);
    const winter=winterAmount(game);
    assert.ok(winter>=0&&winter<=1);
    if(p<=.65)assert.equal(winter,0);
    if(p>=.74)assert.equal(winter,1);
    if(p>.65&&p<.74)assert.ok(winter>0&&winter<1,'snow should crossfade');
    for(const score of [0,200,560,1000,1500]){
     assert.equal(winterAmount({...game,score}),winter);
    }
    if(p>=.74)assert.equal(journeyRain(game),0,'rain and full snow cannot coexist');
   }
  }
  setWeatherMode('winter');
  assert.equal(winterAmount(at(.05)),1);
  setWeatherMode('summer');
  assert.equal(winterAmount(at(.85)),0);
 }finally{setWeatherMode(old)}
});

test('four existing transparent snow overlays crossfade progressively at every boundary',()=>{
 assert.deepEqual(winterOverlayStages(0),[]);
 assert.deepEqual(winterOverlayStages(.125),[{stage:1,alpha:.5}]);
 assert.deepEqual(winterOverlayStages(.25),[{stage:1,alpha:1}]);
 assert.deepEqual(winterOverlayStages(.375),[{stage:1,alpha:.5},{stage:2,alpha:.5}]);
 assert.deepEqual(winterOverlayStages(.5),[{stage:2,alpha:1}]);
 assert.deepEqual(winterOverlayStages(1),[{stage:4,alpha:1}]);
 for(let i=0;i<=100;i++){
  const overlays=winterOverlayStages(i/100);
  assert.ok(overlays.length<=2);
  assert.ok(overlays.every(x=>x.stage>=1&&x.stage<=4&&x.alpha>0&&x.alpha<=1));
 }
});

test('upper tree snow reveal mask covers only the exposed branch cap, never the ceiling trunk strip',async t=>{
 const {stage}=await createNodePixiStage(t);
 const old=new Map(images);
 t.after(()=>{images.clear();for(const [k,v] of old)images.set(k,v)});
 const original={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 const stage4={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 images.set('trees-upper',original);
 images.set('trees-upper-overlay-04',stage4);
 for(let s=1;s<=15;s++)images.delete(winterStageKey(s));
 const side=stage.treePairPool.acquire().upper;
 stage.renderLivingSide(side,undefined,{x:200,y:200,upper:true,width:TREE_WIDTH,length:900,snow:.375});
 assert.equal(side.snowRevealGroup.visible,true,'overlay reveal group should be active when compact stage is absent');
 assert.equal(side.snowMask.visible,true,'coverage grows through spatial mask');
 assert.equal(side.snowOverlay.texture.source,stage.textures.entry(stage4).source);
 assert.ok(side.snowOverlay.texture.frame.y>=49,'overlay starts at the cap splice, below the ceiling');
 assert.equal(side.cap.texture.source,stage.textures.entry(original).source,'authored base tree must remain');
});

test('forest winter atmosphere suppresses duplicate snow and retains cold haze without 2D canvases',async t=>{
 const {stage}=await createNodePixiStage(t);
 const old=getWeatherMode();
 try{
  setWeatherMode('winter');
  stage.beginFrame(390,844,1);
  stage.drawBackground(20,0,0,false,false,1,0,0,0,.45,at(.90));
  assert.equal(stage.winterTintGfx.visible,true,'winter still needs its cold atmospheric haze');
  assert.equal(stage.bgSnowLayer.count,0,'forest sun/mist pass emits zero snow particles');
 }finally{setWeatherMode(old)}
});

test('loose powder falls from the upper branch and sheds from lower caps in wind',()=>{
 const falling=createPixiSink(),settled=createPixiSink();
 drawSnowContact(falling,210,320,.9,8.6,13,false,false,true);
 drawSnowContact(settled,210,320,.9,8.6,13,false,false,false);
 const f=falling.snowFlakes.map(x=>x.y);
 assert.equal(f.length,2);
 assert.ok(f.every(y=>y>=320&&y<=342),'upper tree snow must descend with gravity');
 assert.equal(settled.snowFlakes.length,0);
 const gust=createPixiSink();
 drawSnowContact(gust,210,320,.9,8.6,13,false,true,false,.7,.3);
 assert.equal(gust.snowFlakes.length,1);
 assert.ok(gust.snowFlakes[0].x<210&&gust.snowFlakes[0].y>320);
});

test('snow coverage grows downward monotonically without fading its material',()=>{
 for(let column=0;column<32;column++){
  assert.equal(snowRevealHeight(0,column),0);
  assert.equal(snowRevealHeight(1,column),1);
  let last=0;
  for(let step=0;step<=256;step++){
   const reach=snowRevealHeight(step/256,column);
   assert.ok(reach>=last&&reach<=1);last=reach;
  }
 }
 assert.equal(snowRevealHeight(NaN),0);
 const crystal=createPixiSink();
 drawSnowContact(crystal,0,0,.5,1,0,false,false,false,.5);
 assert.ok(crystal.snowFlakes.length>0);
 assert.ok(crystal.snowFlakes.every(f=>f.alpha>0&&f.alpha<=.92),'contact snow remains visible');
 assert.ok(crystal.snowFlakes.every(f=>f.size>=2.5));
});
