import test from 'node:test';
import assert from 'node:assert/strict';
import {winterBreathSettings} from '../Chaua-Educa-main/js/winter-vfx.mjs';
import {images} from '../Chaua-Educa-main/js/assets.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';

const species=['chaua','snake','hawk'];

test('cold vapour exists only during active winter and respects reduced motion',()=>{
 for(const kind of species){
  assert.equal(winterBreathSettings(kind,0,0),null);
  assert.equal(winterBreathSettings(kind,.18,0),null);
  assert.equal(winterBreathSettings(kind,1,0,{reduced:true}),null);
  assert.equal(winterBreathSettings(kind,1,0,{activity:.95}),null);
  const t=Array.from({length:200},(_,i)=>i*.1).find(t=>
    winterBreathSettings(kind,1,t)!==null);
  assert.ok(t!==undefined,kind+' has no visible winter exhalation');
  const full=winterBreathSettings(kind,1,t);
  assert.ok(full.strength>.01&&full.strength<=.68);
  assert.equal(full.puffs,2);
  const low=winterBreathSettings(kind,1,t,{low:true});
  if(low)assert.equal(low.puffs,1);
  assert.deepEqual(full,winterBreathSettings(kind,1,t),
   'breath cannot randomly change between equal paused frames');
 }
});

test('vapour exclusively samples existing four-frame clay-breath WebP into Pixi breathLayer',async t=>{
 const {stage}=await createNodePixiStage(t);
 const previous=images.get('clay-breath');
 t.after(()=>{if(previous)images.set('clay-breath',previous);else images.delete('clay-breath')});
 const atlas={width:512,height:128,naturalWidth:512,naturalHeight:128};
 images.set('clay-breath',atlas);

 stage.breathLayer.begin();
 stage.emitBreath(44,0,.65,.5,2.85,.34,1,18,-9,2,.85);
 assert.ok(stage.breathLayer.count>=1&&stage.breathLayer.count<=2);
 const source=stage.textures.entry(atlas).source;
 for(let i=0;i<stage.breathLayer.count;i++){
  const tex=stage.breathLayer.pool[i].texture;
  assert.equal(tex.source,source);
  assert.equal(tex.frame.width,128);
  assert.equal(tex.frame.height,128);
  assert.ok(tex.frame.x>=0&&tex.frame.x<=384&&tex.frame.x%128===0);
 }

 stage.breathLayer.begin();
 stage.emitBreath(44,0,.65,.5,2.85,.34,1,18,-9,1,.85);
 assert.ok(stage.breathLayer.count<=1);

 stage.breathLayer.begin();
 stage.emitBreath(44,0,0,.5);
 assert.equal(stage.breathLayer.count,0);
});
