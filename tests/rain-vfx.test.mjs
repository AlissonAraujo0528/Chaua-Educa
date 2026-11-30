import test from 'node:test';
import assert from 'node:assert/strict';
import {drawJourneyRain,drawForegroundRain,drawSurfaceRainImpacts,
 journeyRain,journeyStorm,getWeatherMode,setWeatherMode} from '../Chaua-Educa-main/js/weather.mjs';
import {images} from '../Chaua-Educa-main/js/assets.mjs';
import {climateReferenceSeconds} from '../Chaua-Educa-main/js/climate-progress.mjs';
import {createNodePixiStage,createPixiSink} from './helpers/pixi-node.mjs';

test('depth-layered rain emits deterministic Pixi particles across depth bands',()=>{
 const a=createPixiSink();
 drawJourneyRain(a,960,640,25.5,.85,false,false,.45,.70,340);
 drawForegroundRain(a,960,640,25.5,.85,false,false,.45,.70,340);
 assert.ok(a.rainDrops.length>=80,'rainfall must emit background and foreground drop bands');
 assert.ok(a.vfx.some(x=>x.sheet==='ripples'),'rain ground ripples must exist');
 assert.ok(a.rainDrops.every(d=>d.alpha>0&&d.alpha<=1));
 const b=createPixiSink();
 drawJourneyRain(b,960,640,25.5,.85,false,false,.45,.70,340);
 drawForegroundRain(b,960,640,25.5,.85,false,false,.45,.70,340);
 assert.deepEqual(b.rainDrops,a.rainDrops,'rain emission should be deterministic for fixed time');
 assert.deepEqual(b.vfx,a.vfx);
});
test('reduced motion and background wash layer suppress rain particles cleanly',async t=>{
 const c=createPixiSink();
 drawJourneyRain(c,390,844,10,.7,true,true,.2,.3);
 drawForegroundRain(c,390,844,10,.7,true,true,.2,.3);
 assert.equal(c.rainDrops.length,0);
 assert.equal(c.vfx.length,0);
 const {stage}=await createNodePixiStage(t);
 stage.beginFrame(390,844,1);
 stage.drawBackground(10,0,0,false,true,1,.7,.2,0,.3,null);
 assert.equal(stage.bgRainWashSprite.visible,true,'reduced motion still retains calm atmospheric wash');
 const empty=createPixiSink();
 drawJourneyRain(empty,390,844,10,0,false,true);
 drawForegroundRain(empty,390,844,10,0,false,true);
 assert.equal(empty.rainDrops.length,0);
});
test('rain contact effects are small, local and absent in reduced-motion mode',()=>{
 const c=createPixiSink();
 drawSurfaceRainImpacts(c,200,180,.75,3.4,12,false,false);
 const impacts=c.vfx.filter(x=>x.sheet==='impacts');
 assert.equal(impacts.length,4);
 assert.ok(impacts.every(x=>Math.abs(x.dx+x.dw/2-200)<=30&&Math.abs(x.dy+x.dh/2-180)<=9),
  'impacts must stay on the existing object surface');
 const reduced=createPixiSink();
 drawSurfaceRainImpacts(reduced,200,180,.75,3.4,12,true,true);
 assert.equal(reduced.vfx.length,0);
});
test('wet variant 0 cap and rain sheets are pre-baked in PixiTextureBank',async t=>{
 const {stage}=await createNodePixiStage(t);
 const prev=new Map(images);t.after(()=>{images.clear();for(const [k,v] of prev)images.set(k,v)});
 const wetPage={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 images.set('runtime-wet-0',wetPage);images.set('runtime-wet-1',wetPage);
 const wetCap=stage.textures.wetVariant0Cap({width:512,height:512,naturalWidth:512,naturalHeight:512});
 assert.ok(wetCap);
 assert.equal(stage.textures.wetVariant0Cap({width:512,height:512}),wetCap);
 assert.ok(stage.textures.rainDropSheet(-2));
 assert.ok(stage.textures.vfxImpactsSheet());
});
test('rain occupies autumn, but not snow; no point value controls it',()=>{
 const old=getWeatherMode();
 try{
  setWeatherMode('auto');
  const game={mode:'aventura',seed:104,distance:28000,score:560,
   elapsed:climateReferenceSeconds('aventura',104)*.56};
  assert.ok(journeyRain(game)>.7&&journeyStorm(game,'aventura')>.4);
  for(const score of [0,200,560,999,1000])
   assert.equal(journeyRain({...game,score}),journeyRain(game));
  const winter={...game,elapsed:climateReferenceSeconds('aventura',104)*.85};
  assert.equal(journeyRain(winter),0);
  assert.equal(journeyStorm(winter,'aventura'),0);
  setWeatherMode('winter');
  assert.equal(journeyRain(game),0);
  assert.equal(journeyStorm(game,'aventura'),0);
 }finally{setWeatherMode(old);}
});
test('rain is visibly present without overloading low-detail or mobile scenes',()=>{
 const low=createPixiSink(),high=createPixiSink(),portrait=createPixiSink();
 drawJourneyRain(low,1366,638,24,.9,false,true,.55,.4);
 drawJourneyRain(high,1366,638,24,.9,false,false,.55,.4);
 drawJourneyRain(portrait,390,844,24,.9,false,false,.55,.4);
 assert.ok(high.rainDrops.length>80,'high-quality rain must remain recognizable on desktop');
 assert.ok(high.rainDrops.length>low.rainDrops.length*1.7,'low detail must actually shed rain draw cost');
 assert.ok(portrait.rainDrops.length>35&&portrait.rainDrops.length<high.rainDrops.length,'viewport must scale rain density');
 assert.ok(high.rainDrops.some(d=>d.alpha>.38),'rain is too faint against the bright forest');
 assert.ok(high.rainDrops.every(d=>d.alpha<=1),'invalid opacity');
});
