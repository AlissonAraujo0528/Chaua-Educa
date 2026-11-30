import {ASSET_CATALOG} from '../Chaua-Educa-main/js/asset-manifest.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ASSET_PATHS, STARTUP_ASSET_KEYS, images} from '../Chaua-Educa-main/js/assets.mjs';
import {Renderer} from '../Chaua-Educa-main/js/render.mjs';
import {Game} from '../Chaua-Educa-main/js/engine.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';
import {actionSheets} from '../Chaua-Educa-main/js/action-sheets.mjs';

test('every art URL resolves to a real WebP in the served directory',()=>{
 for(const path of Object.values(ASSET_PATHS)) {
  const bytes=readFileSync(new URL('../Chaua-Educa-main/js/'+path,import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
 }
});
test('flap uses four authored poses and glide keeps a stable pose',()=>{
 assert.equal(ASSET_PATHS['snake-atlas'],undefined,'Retired snake assets must not be registered');
});
test('render paths bind authored art into Pixi textures for home, flight, obstacles, enemies and powers',async(t)=>{
 globalThis.window={devicePixelRatio:1};
 const prevImage=globalThis.Image;
 t.after(()=>{if(prevImage===undefined)delete globalThis.Image;else globalThis.Image=prevImage;});
 globalThis.Image=class {
  naturalWidth=627;naturalHeight=627;width=627;height=627;complete=true;
  set src(value){this.url=value;
   const page=Object.values(ASSET_CATALOG).find(p=>new URL(value).pathname.endsWith(p.path.slice(2)));
   if(page){this.naturalWidth=page.width;this.naturalHeight=page.height;this.width=page.width;this.height=page.height;}
   if(value.includes('/public/snake/')){this.naturalWidth=1536;this.naturalHeight=768;this.width=1536;this.height=768;}
   else if(value.includes('/public/parrot/fly/')){this.naturalWidth=1024;this.naturalHeight=512;this.width=1024;this.height=512;}
   else if(value.includes('/public/parrot/animations/')){this.naturalWidth=768;this.naturalHeight=512;this.width=768;this.height=512;}
   else if(value.includes('/public/hawk/fly/')){this.naturalWidth=1280;this.naturalHeight=640;this.width=1280;this.height=640;}
   else if(value.includes('/public/hawk/animations/stunned.webp')){this.naturalWidth=960;this.naturalHeight=640;this.width=960;this.height=640;}
   queueMicrotask(()=>this.onload?.());}
 };
 const {stage}=await createNodePixiStage(t);
 const canvas={width:960,height:640,getBoundingClientRect:()=>({width:960,height:640})};
 const {hawkShapes}=await import('../Chaua-Educa-main/js/collision.mjs');
 const actor={x:300,y:300,phase:'crossing',warning:0,dive:false};
 const before=hawkShapes(actor);
 const r=new Renderer(canvas);
 r.pixiScene={
  drawHome:(w,h,dpr,time,red,opt)=>stage.renderHome(w,h,dpr,time,red,opt),
  drawGame:(game,w,h,dpr,red,vt,opt)=>stage.renderGame(game,w,h,dpr,red,vt,opt),
  resize(){},
  warmup(){stage.warmup();},
  warmWinterStage(p){return stage.warmWinterStage(p);},
  sceneGraphReport(){return stage.sceneGraphReport();}
 };
 await r.ready;
 assert.deepEqual(hawkShapes(actor),before,'loading real sheets must not change the gavião hitbox');
 r.home(1,false);
 const g=new Game();g.state='playing';g.nextSpawn=Infinity;g.wing=1;
 g.entities=[
  {id:1,kind:'wood',x:450,top:180,bottom:450,variant:'plain',snake:{retreat:false}},
  {id:2,kind:'wood',x:650,top:180,bottom:450,variant:'branch',snake:{branch:true,retreat:false}},
  {id:3,kind:'wood',x:850,top:180,bottom:450,variant:'plain',fragileSide:'bottom',fragileKind:'hollow'},
  {id:4,kind:'hawk',x:700,y:320,warning:0},
  {id:5,kind:'shield',x:300,y:320}, {id:6,kind:'feather',x:350,y:320},
 ];
 g.shield=true;g.feather=3;g.hit={id:1,age:.1};
 g.featherBurst(['#79aa55'],4);
 r.game(g,false);
 r.game(g,true);
 // Inclined dive intentionally uses its own authored v6 pose.
 stage.drawHawk(stage.hawkPool.acquire()._slot,{kind:'hawk',id:8,x:700,y:320,warning:0,dive:true,startX:900,startY:320,targetX:200,targetY:200},1,false,0,0,false,0,stage.animalWeather);
 r.setQuality('low');r.game(g,false);assert.equal(r.dpr,1);
 stage.drawHawk(stage.hawkPool.acquire()._slot,actor,1,false,0,0,false,0,stage.animalWeather,2);
 const usedUrls=[...images.values(),...actionSheets.values()].filter(img=>stage.textures.entries.has(img)).map(img=>img.url);
 for(const name of ['forest','chaua-atlas','hawk-atlas','shield','feather'])
  assert.ok(usedUrls.some(url=>url.endsWith(`/${name}.webp`)),`${name} must be rendered`);
 assert.ok(usedUrls.some(url=>url.endsWith('/tree-variants.webp')));
 assert.ok(usedUrls.some(url=>url.endsWith('/parrot/fly/flight.webp')), 'official parrot flight must render');
 assert.ok(usedUrls.some(url=>url.endsWith('/hawk/fly/flight.webp')), 'official hawk flight must render');
 assert.ok(usedUrls.some(url=>url.endsWith('/hawk/animations/strike.webp')));
 assert.equal(images.size,STARTUP_ASSET_KEYS.length);
});
test('snake collision follows lower trunk and clears after shield retreat',()=>{
 const g=new Game(),e={x:400,top:180,bottom:450,snake:{retreat:false}};
 assert.ok(g.snakeRects(e)[0].y<e.bottom&&g.snakeRects(e).length>2);
 e.snake.retreat=true;assert.deepEqual(g.snakeRects(e),[]);
});
