import test from 'node:test';
import assert from 'node:assert/strict';
import {FOREST_ART} from '../Chaua-Educa-main/js/forest-art-data.mjs';
import {SPRITES} from '../Chaua-Educa-main/js/sprite-data.mjs';
import {ASSET_PATHS,images} from '../Chaua-Educa-main/js/assets.mjs';
import {snakePlacement} from '../Chaua-Educa-main/js/snake-a2.mjs';
import {snakeA2Pose,snakeA2HeadRect,snakeA2CollisionRects} from '../Chaua-Educa-main/js/snake-a2.mjs';
import {birdFoot} from '../Chaua-Educa-main/js/render.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';

test('new reference art loads through the shared cache with four upper/lower variants',()=>{
 for(const k of ['trees-lower','trees-upper'])assert.match(ASSET_PATHS[k],/assets\/v7\//);
 for(const kind of ['lower','upper']){
  assert.equal(FOREST_ART[kind].length,4);
  for(const f of FOREST_ART[kind])assert.ok(f.core[1]>f.core[0]&&f.spliceY>f.content[1]&&f.spliceY<f.endY);
 }
 assert.equal(SPRITES.snake,undefined,'Do not register the retired snake');
 assert.equal(FOREST_ART.snake,undefined);
});
test('all authored tree variants extend continuously via mirrored TilingSprite without stretching the illustrated cap',async t=>{
 const {stage}=await createNodePixiStage(t);
 const backup=new Map(images);t.after(()=>{images.clear();for(const [k,v] of backup)images.set(k,v)});
 const atlas={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 images.set('trees-lower',atlas);images.set('trees-upper',atlas);
 const pair=stage.treePairPool.acquire();
 for(const upper of [true,false])for(let variant=0;variant<4;variant++){
  const side=upper?pair.upper:pair.lower;
  stage.renderLivingSide(side,undefined,{x:500,y:upper?180:420,upper,width:110,length:900,variant});
  assert.equal(side.cap.visible,true);
  assert.equal(side.bark.visible,true);
  const frame=side.cap.texture.frame;
  assert.ok(Math.abs(frame.width/frame.height-side.cap.width/side.cap.height)<1e-6,'authored art must keep its aspect ratio');
  assert.ok(side.bark.height>0);
  assert.equal(side.bark.texture.height,192,'repeat a complete reflected 96px bark tile in WebGL');
 }
});
test('refuge branch uses a measured wood contact, not an unrelated rectangle',async t=>{
 const {stage}=await createNodePixiStage(t);
 const backup=new Map(images);t.after(()=>{images.clear();for(const [k,v] of backup)images.set(k,v)});
 images.set('trees-lower',{width:1024,height:1024,naturalWidth:1024,naturalHeight:1024});
 const f=FOREST_ART.lower[3],rs=215/(f.core[1]-f.core[0]),perch=f.perch,support=357+birdFoot(1.04);
 stage.renderLivingSide(stage.refugeView,undefined,{
  x:330+7-(perch[0]-f.anchor[0])*rs,
  y:support-4-(perch[1]-f.anchor[1])*rs,
  width:215,length:900,variant:3
 });
 const cap=stage.refugeView.cap,scale=cap.width/f.content[2];
 const x=cap.x+(perch[0]-f.content[0])*scale,y=cap.y+(perch[1]-f.content[1])*scale;
 assert.ok(Math.abs(x-337)<1e-6);
 assert.ok(Math.abs(y-(support-4))<1e-6);
});
test('official A2 snake uses artwork-aligned masks, not v7 animated fallback',()=>{
 for(const phase of ['watching','warning','windup','striking','recovering'])for(let age=0;age<5;age+=.07){
  const wood={x:500,bottom:420,snake:{phase,age,warningAge:age,phaseAge:age}};
  const p=snakePlacement(wood),r=snakeA2HeadRect(wood),clip=snakeA2Pose(wood.snake);
  assert.equal(p.facing,1);assert.ok(r.w>5&&r.h>5);
  assert.ok(clip.frame>=0&&clip.frame<8);
  assert.ok(snakeA2CollisionRects(wood).length>0);
 }
});
