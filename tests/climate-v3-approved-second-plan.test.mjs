import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,STEP,FLIGHT} from '../Chaua-Educa-main/js/engine.mjs';
import {journeySeason} from '../Chaua-Educa-main/js/seasons.mjs';
import {climateReferenceSeconds} from '../Chaua-Educa-main/js/climate-progress.mjs';
import {physicsWind,flightGust,journeyWind,setWeatherMode,getWeatherMode,drawJourneyRain}
 from '../Chaua-Educa-main/js/weather.mjs';
import {hawkAction} from '../Chaua-Educa-main/js/action-states.mjs';
import {images} from '../Chaua-Educa-main/js/assets.mjs';
import {shapesHitRect,intersects,rectShape} from '../Chaua-Educa-main/js/collision.mjs';
import {ForestAudio} from '../Chaua-Educa-main/js/audio.mjs';
import {lightningStrikeAt,LIGHTNING_FLASH_SECONDS} from '../Chaua-Educa-main/js/lightning.mjs';
import {createNodePixiStage,createPixiSink} from './helpers/pixi-node.mjs';

test('visual interpolation preserves prototype-inherited seed/mode for Pixi seasonal layer',async t=>{
 const {stage}=await createNodePixiStage(t);
 const previous=getWeatherMode();t.after(()=>setWeatherMode(previous));
 setWeatherMode('auto');
 const g=new Game({seed:217});
 g.mode='tranquilo';g.elapsed=climateReferenceSeconds(g.mode,g.seed)*.375;g.state='playing';g.snapshot();
 const interpolated=g.visual(1);
 assert.equal(interpolated.mode,'tranquilo');
 assert.equal(interpolated.seed,217);
 assert.equal(Object.hasOwn(interpolated,'mode'),false);
 assert.equal(Object.hasOwn(interpolated,'seed'),false);
 const atlas={width:1672,height:941,naturalWidth:1672,naturalHeight:941};
 const state=journeySeason(interpolated);
 assert.equal(state.to,1,'expect summer before autumn boundary');
 stage.seasonalLayer.draw(atlas,state,0,0,950,600);
 assert.equal(stage.seasonalLayer.layers[0].texture,stage.seasonalLayer.frames[1],'summer source missing');
});

test('physical speed is completely independent of manual season and weather selection',t=>{
 const prev=getWeatherMode();t.after(()=>setWeatherMode(prev));
 const g=new Game({seed:104});g.mode='aventura';
 for(const mode of ['aventura','tranquilo']){
  g.mode=mode;
  for(const d of [0,10500,16000,20000,28000,37900,71000,72200]){
   g.distance=d;setWeatherMode('auto');
   const speed=g.speed,reference=physicsWind(d,mode,false),gust=flightGust(d,mode,false);
   for(const setting of ['spring','summer','autumn','winter','storm','rain','auto']){
    setWeatherMode(setting);
    assert.equal(g.speed,speed,`${mode}, ${d}, ${setting} altered physical motion`);
    assert.equal(physicsWind(d,mode,false),reference);
    assert.equal(flightGust(d,mode,false),gust);
   }
  }
 }
 setWeatherMode('storm');
 assert.equal(physicsWind(16000,'aventura',true),0);
 assert.notEqual(journeyWind(16000,'aventura'),physicsWind(16000,'aventura'));
});

test('route gusts push the bird up and down while the tutorial stays calm',()=>{
 const samples=Array.from({length:28},(_,i)=>71000+i*75);
 for(const mode of ['aventura','tranquilo']){
  const distances=samples.map(distance=>distance*(mode==='tranquilo'?.6:1));
  const strengths=distances.map(distance=>flightGust(distance,mode));
  assert.ok(Math.max(...strengths)>.3);
  assert.ok(Math.min(...strengths)<-.3);
  for(const sign of [-1,1]){
   const g=new Game({seed:104});
   g.mode=mode;g.state='playing';g.y=320;g.vy=0;g.nextSpawn=Infinity;
   g.distance=distances[strengths.findIndex(value=>value*sign>.3)];
   g.tick(STEP);
   const baseline=FLIGHT.gravity*STEP;
   assert.ok((g.vy-baseline)*sign>0);
  }
 }
 assert.equal(flightGust(72000,'aventura',true),0);
});

test('ascending hawk preserves the wingbeat action instead of inverted dive art',()=>{
 for(const [y,up] of [[175,true],[425,false]]){
  const g=new Game({seed:104});
  g.state='playing';g.elapsed=100;g.sequence=4;g.mode='aventura';
  g.y=y;g.hawkSequence=up?1:0;g.entities=[];g.spawn();
  const hawk=g.entities.find(e=>e.kind==='hawk');
  assert.ok(hawk,'solo hawk did not spawn');
  assert.equal(hawk.ascent,up);
  assert.equal(hawk.dive,!up);
  if(up){
   assert.ok(hawk.startY>hawk.targetY,'ascending hawk should climb');
   assert.equal(hawkAction({...hawk,warning:0},5,false).sheet,'hawk-flight');
  }else{
   assert.ok(hawk.startY<hawk.targetY,'true dive should descend');
   assert.equal(hawkAction({...hawk,warning:0},5,false),null);
  }
 }
});

test('camera-bounded bark keeps one cached GPU pattern tile and the unchanged authored cap',async t=>{
 const {stage}=await createNodePixiStage(t);
 const backup=new Map(images);t.after(()=>{images.clear();for(const [k,v] of backup)images.set(k,v)});
 const art={width:512,height:512,naturalWidth:512,naturalHeight:512};images.set('tree-variants',art);
 const pair=stage.treePairPool.acquire();
 for(const upper of [true,false]){
  const side=upper?pair.upper:pair.lower;
  stage.renderVariantSide(side,undefined,{x:400,y:190,upper,kind:'moss',snow:0,rain:0,visibleReach:1000});
  const fullH=side.bark.height,fullTex=side.bark.texture,fullCapW=side.cap.width,fullCapH=side.cap.height;
  stage.renderVariantSide(side,undefined,{x:400,y:190,upper,kind:'moss',snow:0,rain:0,visibleReach:240});
  assert.equal(side.cap.width,fullCapW,'camera culling must preserve the authored cap');
  assert.equal(side.cap.height,fullCapH);
  assert.ok(side.bark.height<fullH,'offscreen bark must be culled');
  assert.ok(side.bark.height>0,'visible bark must remain');
  assert.equal(side.bark.texture,fullTex,'changing reach must reuse the warmed bark texture');
 }
});

test('conservative broad-phase agrees with old exact SAT on varied overlaps and edge contacts',()=>{
 let state=14591;
 const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 for(let i=0;i<1000;i++){
  const r={x:random()*300-150,y:random()*240-120,w:10+random()*75,h:10+random()*85};
  const make=()=>{const x=random()*340-170,y=random()*280-140,w=2+random()*120,h=2+random()*80;return rectShape({x,y,w,h})};
  const shapes=[make(),make()];
  const before=shapes.some(poly=>intersects(poly,rectShape(r)));
  assert.equal(shapesHitRect(shapes,r),before,`SAT broadphase mismatched test ${i}`);
 }
});

test('atmospheric gradient cache reuses GPU textures across frames and resize',async t=>{
 const {stage}=await createNodePixiStage(t);
 const old=getWeatherMode();t.after(()=>setWeatherMode(old));setWeatherMode('summer');
 stage.beginFrame(1366,638,1);
 stage.drawBackground(1,0,0,false,false,1,0,0,0,.20,{mode:'aventura',seed:104,elapsed:220,distance:28000});
 const gradCount=stage.textures.gradients.size;
 assert.ok(gradCount>0);
 stage.beginFrame(1366,638,1);
 stage.drawBackground(1.3,0,0,false,false,1,0,0,0,.20,{mode:'aventura',seed:104,elapsed:220,distance:28000});
 assert.equal(stage.textures.gradients.size,gradCount,'background rebuilt gradient textures at same size');
 stage.beginFrame(390,844,1);
 stage.drawBackground(1.8,0,0,false,false,1,0,0,.7,0,{mode:'aventura',seed:104,elapsed:220,distance:28000});
 assert.equal(stage.fogSprite.visible,true);
 const fogTex=stage.fogSprite.texture;
 stage.beginFrame(390,844,1);
 stage.drawBackground(2.0,0,0,false,false,1,0,0,.7,0,{mode:'aventura',seed:104,elapsed:220,distance:28000});
 assert.equal(stage.fogSprite.texture,fogTex);
 const wx=createPixiSink();
 drawJourneyRain(wx,1366,638,2,.8,false,false,.3);
 assert.ok(wx.rainDrops.length>0);
});

test('lightning uses cached RenderTexture bolt and single screen flash without Gaussian blur',async t=>{
 const {stage}=await createNodePixiStage(t);
 const time=lightningStrikeAt(0).startsAt+LIGHTNING_FLASH_SECONDS*.2;
 stage.beginFrame(900,600,1);
 stage.drawBackground(time,0,0,false,false,1,0,1,0,0,null);
 assert.equal(stage.lightningBgGfx.visible,true);
 assert.equal(stage.lightningBoltSprite.visible,true);
 const tex=stage.lightningBoltSprite.texture;
 assert.equal(stage.textures.lightningBolt(0,900,600).texture,tex);
 assert.equal(stage.fgLightningGfx.blendMode,'screen');
});

test('WebAudio graph suspends when hidden and resumes on visibility restoration',async()=>{
 let state='running',suspends=0,resumes=0;
 const context={currentTime:2,get state(){return state},
  suspend(){suspends++;state='suspended';return Promise.resolve()},
  resume(){resumes++;state='running';return Promise.resolve()}};
 const gain={setTargetAtTime(){}};
 const audio=new ForestAudio(()=>context);
 audio.context=context;audio.master={gain};audio.ambient={gain};
 audio.thunder={gain};audio.filter={frequency:{setTargetAtTime(){}}};
 audio.enabled=true;audio.visible=true;audio.nextFilter=1000;
 audio.update('playing',false,0,0,0,1,.5);
 assert.equal(suspends,1);assert.equal(context.state,'suspended');
 audio.update('playing',true,0,0,0,1,.5);
 await Promise.resolve();
 assert.equal(resumes,1);assert.equal(context.state,'running');
});
