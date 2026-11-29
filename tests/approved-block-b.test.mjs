import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {images} from '../Chaua-Educa-main/js/assets.mjs';
import {RUNTIME_ART} from '../Chaua-Educa-main/js/runtime-art-data.mjs';
import {winterCapFrame,winterCapKey,winterStageKey} from '../Chaua-Educa-main/js/precomposed-winter.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';
const root=new URL('../Chaua-Educa-main/assets/',import.meta.url);

test('winter assets and six shedding frames remain available in runtime',()=>{
 for(const kind of ['lower','upper']){
  for(const stage of ['snow-04','overlay-04']){
   const file=new URL(`Seasons/Winter/trees-${kind}-${stage}.webp`,root);
   const b=readFileSync(file);
   assert.equal(b.toString('ascii',8,12),'WEBP',file.pathname);
  }
 }
 for(let i=0;i<6;i++)assert.ok(Object.keys(RUNTIME_ART.fx.frames).some(k=>k.startsWith(`snow-${i}-`)));
 for(const page of RUNTIME_ART.fx.pages)assert.ok(existsSync(new URL(page.path.replace('../assets/',''),root)));
});
test('winter lower cap starts before old y20 clip; upper tips extend cleanly in Pixi',async t=>{
 const {stage}=await createNodePixiStage(t);
 const base={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 const cap={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 const old=new Map(images);
 images.set('trees-lower',base);images.set('trees-upper',base);
 for(let s=1;s<=15;s++)images.set(winterStageKey(s),cap);
 images.set(winterCapKey(winterCapFrame('lower',8,0)[0]),cap);
 images.set(winterCapKey(winterCapFrame('upper',8,0)[0]),cap);
 try{
  const pair=stage.treePairPool.acquire();
  stage.renderLivingSide(pair.lower,undefined,{x:500,y:250,width:160,snow:.5,upper:false,variant:0});
  assert.equal(pair.lower.cap.visible,true);
  assert.equal(pair.lower.cap.texture.source,stage.textures.entry(cap).source,'lower cap must draw precomposed winter cap');
  assert.ok(pair.lower.cap.y<250,'lower cap starts above obstacle edge');
  stage.renderLivingSide(pair.upper,undefined,{x:500,y:250,width:160,snow:.5,upper:true,variant:0});
  assert.equal(pair.upper.cap.visible,true);
  assert.equal(pair.upper.cap.texture.source,stage.textures.entry(cap).source,'upper trunk winter cap must remain visible');
 }finally{images.clear();for(const [k,v] of old)images.set(k,v);}
});
