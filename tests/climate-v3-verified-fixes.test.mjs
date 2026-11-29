import {winterCapFrame,winterCapKey,winterStageKey} from '../Chaua-Educa-main/js/precomposed-winter.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,STEP} from '../Chaua-Educa-main/js/engine.mjs';
import {ASSET_PATHS,images} from '../Chaua-Educa-main/js/assets.mjs';
import {hawkAction} from '../Chaua-Educa-main/js/action-states.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';

test('240Hz visual interpolation moves particles and score popups without touching simulation',()=>{
 const game=new Game({seed:104});
 game.state='playing';game.nextSpawn=Infinity;
 game.particle({x:100,y:250,vx:120,vy:-60,life:.75,maxLife:.75,rotation:.3,spin:3,feather:true,color:'#fff'});
 game.popups.push({x:320,y:180,text:'+10',gold:false,life:.8});
 const before=JSON.stringify(game);
 game.advanceEffects(STEP);
 const currentParticle={...game.particles[0]},currentPopup={...game.popups[0]};
 const simulation=JSON.stringify(game);
 const v0=game.visual(0),x0=v0.particles[0].x,y0=v0.popups[0].y;
 const v25=game.visual(.25),x25=v25.particles[0].x;
 const v50=game.visual(.5),x50=v50.particles[0].x,y50=v50.popups[0].y;
 const v75=game.visual(.75),x75=v75.particles[0].x;
 const v100=game.visual(1),x100=v100.particles[0].x;
 assert.equal(x0,100);
 assert.equal(x100,currentParticle.x);
 assert.ok(Math.abs(x25-(100+(currentParticle.x-100)*.25))<1e-10);
 assert.ok(Math.abs(x50-(100+(currentParticle.x-100)*.5))<1e-10);
 assert.ok(Math.abs(x75-(100+(currentParticle.x-100)*.75))<1e-10);
 assert.ok(Math.abs(y0-180)<1e-10);
 assert.ok(Math.abs(y50-(180+(currentPopup.y-180)*.5))<1e-10);
 assert.equal(JSON.stringify(game),simulation,'render interpolation mutated real physics');
 assert.notEqual(before,simulation,'effects never advanced');
});

test('gavião keeps the same real flight atlas across the crossing to leaving boundary',()=>{
 const crossing=hawkAction({id:13,warning:0,dive:false,phase:'crossing'},2.5,false);
 const leaving=hawkAction({id:13,warning:0,dive:false,phase:'leaving'},2.5,false);
 assert.ok(crossing);
 assert.ok(leaving);
 assert.equal(crossing.sheet,'hawk-flight');
 assert.deepEqual(crossing,leaving,'gavião switched to a mismatched legacy sheet at x=player');
 assert.equal(hawkAction({dive:true,phase:'leaving',warning:0},2.5,false),null,
  'inclined dive must continue using its established original art');
});

test('unused winter textures stay out of boot while overlay-04 and shedding remain available',()=>{
 for(const kind of ['lower','upper']){
  assert.equal(ASSET_PATHS[`trees-${kind}-snow`],undefined);
  for(const i of [1,2,3])assert.equal(ASSET_PATHS[`trees-${kind}-snow-0${i}`],undefined);
  assert.ok(ASSET_PATHS[`trees-${kind}-snow-04`]);
  for(const i of [1,2,3])assert.equal(ASSET_PATHS[`trees-${kind}-overlay-0${i}`],undefined);
  assert.ok(ASSET_PATHS[`trees-${kind}-overlay-04`]);
 }
 assert.ok(ASSET_PATHS['runtime-fx-0'],'packed shedding remains required');
});

test('snow in variant trunks is painted on lower exposed cap once, not tiled along bark or inverted onto ceiling',async t=>{
 const {stage}=await createNodePixiStage(t);
 const previous=new Map(images);
 t.after(()=>{images.clear();for(const [k,v] of previous)images.set(k,v)});
 const base={width:512,height:512,naturalWidth:512,naturalHeight:512};
 const snow={width:512,height:512,naturalWidth:512,naturalHeight:512};
 images.set('tree-variants',base);
 images.set(winterCapKey(winterCapFrame('special',15,0)[0]),snow);
 images.set(winterStageKey(15),snow);
 const pair=stage.treePairPool.acquire();
 stage.renderVariantSide(pair.lower,undefined,{x:400,y:190,upper:false,kind:'rot',snow:1});
 assert.equal(pair.lower.cap.visible,true,'lower variant trunk must show snow cap once');
 assert.equal(pair.lower.cap.texture.source,stage.textures.entry(snow).source);
 assert.equal(pair.lower.bark.visible,true,'lower bark tiling stays separate');
 assert.equal(pair.lower.bark.texture.height,192,'bark tiles use mirrored base tree tile instead of snow strip');
 assert.notEqual(pair.lower.bark.texture.source,stage.textures.entry(snow).source,'do not repeat snow bark strip over the entire trunk');
 stage.renderVariantSide(pair.upper,undefined,{x:400,y:190,upper:true,kind:'rot',snow:1});
 assert.equal(pair.upper.cap.visible,true);
 assert.equal(pair.upper.cap.texture.source,stage.textures.entry(base).source,'rotated cut-face snow would stick to the underside of hanging trees');
});
