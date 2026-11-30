import {JOURNEY_LENGTH} from '../Chaua-Educa-main/js/journey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, STEP } from '../Chaua-Educa-main/js/engine.mjs';
import { birdBlend, hawkBlend, impactPose, borderCells } from '../Chaua-Educa-main/js/motion.mjs';
import { images } from '../Chaua-Educa-main/js/assets.mjs';
import {preloadActionSheets} from '../Chaua-Educa-main/js/action-sheets.mjs';
import {preloadSnakeA2} from '../Chaua-Educa-main/js/snake-a2.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';

function weights({pose,next,blend}) {
    const result=[0,0,0,0];result[pose]+=1-blend;result[next]+=blend;return result;
}
function close(a,b,tolerance=1e-4){assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);}

test('bird and hawk blends remain continuous across every pose boundary',()=>{
    for(const wing of [.75,.5,.25,0]){
        const a=weights(birdBlend(wing+1e-8)),b=weights(birdBlend(wing-1e-8));
        a.forEach((value,i)=>close(value,b[i]));
    }
    for(const t of [0,.25,.5,.75,1]){
        // Positive whole cycle avoids the intentional static time=0 preview.
        const a=weights(hawkBlend((t+1-1e-8)/3.2)),b=weights(hawkBlend((t+1+1e-8)/3.2));
        a.forEach((value,i)=>close(value,b[i]));
    }
    assert.deepEqual(birdBlend(1,true),{pose:1,next:1,blend:0});
    assert.deepEqual(hawkBlend(10,{reduced:true}),{pose:0,next:0,blend:0});
});

async function prepareActionTestImages(){
  // Unit tests verify draw transforms with synthetic Image metadata; actual
  // source artwork/pixels are always checked in the Chromium integration suite.
  if(typeof globalThis.Image==='undefined')globalThis.Image=class {
    naturalWidth=0;naturalHeight=0;
    set src(url){
      const path=String(url);
      if(path.includes('/parrot/fly/'))[this.naturalWidth,this.naturalHeight]=[1024,512];
      if(path.includes('/parrot/animations/impact.webp'))[this.naturalWidth,this.naturalHeight]=[768,512];
      if(path.includes('/parrot/animations/bite.webp'))[this.naturalWidth,this.naturalHeight]=[256,256];
      if(path.includes('/hawk/fly/'))[this.naturalWidth,this.naturalHeight]=[1280,640];
      if(path.includes('/hawk/animations/strike.webp'))[this.naturalWidth,this.naturalHeight]=[640,640];
      if(path.includes('/hawk/animations/stunned.webp'))[this.naturalWidth,this.naturalHeight]=[960,640];
      if(path.includes('/snake/'))[this.naturalWidth,this.naturalHeight]=[1536,768];
      this.width=this.naturalWidth;this.height=this.naturalHeight;
      queueMicrotask(()=>this.onload?.());
    }
    async decode(){}
  };
  await Promise.all([preloadActionSheets(),preloadSnakeA2()]);
}
test('impact starts at the exact flight anchor and settles without a full-body spin',async t=>{
    const {stage}=await createNodePixiStage(t);
    await prepareActionTestImages();
    assert.deepEqual(impactPose(0),{angle:-0,x:-0,y:0});
    assert.ok(Math.abs(impactPose(.001).angle)<.00001);
    assert.ok(Math.abs(impactPose(1).angle)<Math.PI/2);
    assert.deepEqual(impactPose(1,true),impactPose(0));
    images.set('chaua-atlas',{width:1536,height:1536,naturalWidth:1536,naturalHeight:1536});
    stage.drawBirdLayer(
     {x:10,y:20,defeated:true,impactProgress:0,angle:.1},
     stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,
     stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false
    );
    assert.equal(stage.birdHolder.rotation,.1);
});

test('world-indexed terrain keeps the same leaves through wrap and covers ultrawide views',()=>{
    const before=borderCells(179.99,180,0,2200),after=borderCells(180.01,180,0,2200);
    for(const leaf of before){const next=after.find(n=>n.index===leaf.index);if(next)close(leaf.x-next.x,.02);}
    assert.ok(after.at(-1).x>=2200);assert.ok(after[0].x<=0);
});

test('flight interpolation includes terrain, wings and animals without mutating physics',()=>{
    const g=new Game();g.state='playing';g.nextSpawn=Infinity;g.wing=.7;
    g.entities=[{id:1,kind:'hawk',x:700,y:240,retreat:true,dazed:true,tumbleAngle:0,fallVy:-170},
        {id:2,kind:'wood',x:900,top:180,bottom:440,snake:{retreat:true,retreatTime:.2}}];
    g.tick(STEP);const before=JSON.stringify(g);const v=g.visual(.5);
    close(v.distance,g.distance/2);close(v.sceneTime,g.sceneTime/2);
    close(v.wing,(.7+g.wing)/2);
    close(v.entities[0].tumbleAngle,g.entities[0].tumbleAngle/2);
    close(v.entities[1].snake.retreatTime,(.2+g.entities[1].snake.retreatTime)/2);
    assert.equal(JSON.stringify(g),before);
    g.pause();const time=g.sceneTime;g.tick(1);assert.equal(g.sceneTime,time);
    g.state='quiz';g.tick(1);assert.equal(g.sceneTime,time);
    g.state='playing';g.end(false,'impact',true);g.tick(STEP);assert.ok(g.sceneTime>time);
});

test('snake retreat never changes or fades the supporting procedural trunk',async t=>{
    const {stage}=await createNodePixiStage(t);
    await prepareActionTestImages();
    const atlas={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
    images.set('trees-lower',atlas);images.set('trees-upper',atlas);
    const results=[];
    for(const retreatTime of [0,.5,1.5]){
        const pair=stage.treePairPool.acquire();
        stage.drawObstacle(
         pair,{id:1,x:450,top:180,bottom:440,variant:'plain',snake:{retreat:true,retreatTime}},
         {elapsed:4,sceneTime:4,mode:'aventura',seed:104,tutorial:false},
         false,{top:0,bottom:640,winter:0,wind:0,rain:0},false,undefined,stage.animalWeather
        );
        results.push([pair.lower.bark.alpha,pair.lower.cap.alpha,pair.lower.cap.visible,pair.upper.cap.visible]);
    }
    assert.deepEqual(results[0],[1,1,true,true]);
    assert.deepEqual(results[1],results[0]);
    assert.deepEqual(results[2],results[0]);
});

test('reduced motion fixes the hawk pose and removes all tumble rotation',async t=>{
    const {stage}=await createNodePixiStage(t);
    await prepareActionTestImages();
    images.set('hawk-atlas',{width:1536,height:1536,naturalWidth:1536,naturalHeight:1536});
    const slot=stage.hawkPool.acquire()._slot;
    stage.drawHawk(slot,{x:400,y:320,retreat:true,dazed:true,tumbleAngle:9},0,true,0,0,false,0,stage.animalWeather);
    assert.equal(slot.holder.rotation,0);
});

test('legacy hollow art uses variant cap without rectangular clip cutouts',async t=>{
    const {stage}=await createNodePixiStage(t);
    images.set('tree-variants',{width:512,height:512,naturalWidth:512,naturalHeight:512});
    const side=stage.treePairPool.acquire().lower;
    stage.renderVariantSide(side,undefined,{x:400,y:200,upper:false,kind:'hollow'});
    assert.equal(side.cap.visible,true);
    assert.equal(side.snowRevealGroup.visible,false);
    assert.equal(side.shardsGroup.visible,false);
});

test('pepper, feather and their combination apply consistently to fruit, route and quiz',()=>{
    for(const [feather,pepper,multiplier] of [[0,0,1],[5,0,2],[0,5,2],[5,5,4]]){
        const g=new Game();g.state='playing';g.feather=feather;g.pepper=pepper;g.nextSpawn=Infinity;
        g.routes.set(1,{total:2,collected:0,awarded:false,failed:false});
        for(let i=0;i<2;i++)g.collect({id:i,kind:'fruit',route:1,variety:0,x:400,y:300});
        assert.equal(g.score,(6+2)*multiplier);
        g.elapsed=30;assert.equal(g.maybeOpenQuiz(),true);assert.equal(g.quizMultiplier,multiplier);
        g.answer(g.question.answer);g.answer(g.question.answer);
        assert.equal(g.score,10*multiplier);assert.equal(g.correct,1);
    }
});

test('simultaneous fatal hazards stop scoring and emit one loss',()=>{
    const events=[],g=new Game({onEvent:e=>events.push(e)});g.state='playing';g.y=300;g.nextSpawn=Infinity;
    g.entities=[{id:1,kind:'wood',x:g.x,top:350,bottom:500},
        {id:2,kind:'fruit',x:g.x,y:g.y,variety:0},
        {id:3,kind:'hawk',x:g.x,y:g.y,startX:g.x,startY:g.y,targetX:0,targetY:g.y,warning:0}];
    g.tick(STEP);g.end(false,'another call');
    assert.equal(events.filter(e=>e.type==='lose').length,1);assert.equal(g.score,0);assert.equal(g.fruits,0);
});

test('stage palette starts smoothly and the recoiling hawk leaves without tumbling',async()=>{
    const g=new Game();g.state='playing';g.distance=JOURNEY_LENGTH/4-.1;g.stageAge=40;g.y=300;g.nextSpawn=Infinity;
    g.tick(STEP);assert.equal(g.stage,1);assert.ok(g.visual(.1).stageAge<STEP*2);
    const {advanceHawk}=await import('../Chaua-Educa-main/js/animals.mjs');
    const hawk={x:400,y:300,retreat:true,dazed:true,fallVy:0};
    advanceHawk(hawk,.1,200,220);assert.equal(hawk.fallVy,0);assert.equal(hawk.tumbleAngle,0);assert.equal(hawk.y,293.4);assert.equal(hawk.x,415);
});
