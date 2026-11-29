// Browser regression for the ONLY production snake implementation: official A2.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');

(async()=>{
 const browser=await launchChromium();
 try{
  const page=await browser.newPage({viewport:{width:960,height:640}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  const checks=await page.evaluate(async()=>{
   const {advanceSnake}=await import('/js/animals.mjs');
   const {isSnakeA2Ready,snakeA2Pose,snakeA2HeadRect,snakeA2CollisionRects}=await import('/js/snake-a2.mjs');
   const canvas=document.createElement('canvas');
   canvas.width=960;canvas.height=640;
   canvas.style.cssText='position:fixed;inset:0;width:960px;height:640px';
   document.body.replaceChildren(canvas);
   const {stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:960,height:640,background:false});
   if(!isSnakeA2Ready())throw Error('Official A2 art failed to load');
   let draws=0,legacy=0,wrongImage=0,nonA2Frames=0,opaque=0;
   const inspectDrawn=()=>{
    const frameDraws=stage.snakePool.count;
    draws+=frameDraws;
    for(let i=0;i<frameDraws;i++){
     const sp=stage.snakePool.items[i];
     const src=sp.texture?.source?.resource?.src||'';
     if(/\/assets\/v[678]\/(?:snake|snake-wrap)/.test(src))legacy++;
     if(!/\/public\/snake\/(?:base|attack|reactions)\//.test(src))wrongImage++;
     if(sp.texture?.frame?.width!==384||sp.texture?.frame?.height!==384)nonA2Frames++;
    }
    return frameDraws;
   };
   const wood={id:11,kind:'wood',x:400,top:130,bottom:460,variant:'plain',snake:{age:0}};
   const phases=new Set(),sheets=new Set();let maxDraws=0,frames=0,validHeads=0;
   for(let i=0;i<410;i++){
    advanceSnake(wood,1/120,300);
    stage.beginFrame(960,640,1);
    stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
    stage.drawSnake(stage.snakePool.acquire(),wood,false,0,i/120,false,0,stage.animalWeather);
    stage.finishFrame();
    const frameDraws=inspectDrawn();
    maxDraws=Math.max(maxDraws,frameDraws);
    const pose=snakeA2Pose(wood.snake,false);
    phases.add(pose.state);sheets.add(pose.key);
    const rects=snakeA2CollisionRects(wood,false),head=snakeA2HeadRect(wood,false);
    if(!head||head.w<=0||head.h<=0||rects.length<10)
     throw Error('A2 collision/head shape vanished during flight: '+pose.state);
    validHeads++;
    if(i%32===0){
     const p=extractRGBA(960,640);
     if(p.some((v,j)=>j%4===3&&v>0))opaque++;
    }
    frames++;
   }
   // Shield stun uses the original authored A2 reaction sheet, not legacy art.
   wood.snake={phase:'retreat',retreat:true,dazed:true,retreatTime:1.2,age:5};
   stage.beginFrame(960,640,1);
   stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
   stage.drawSnake(stage.snakePool.acquire(),wood,false,0,5,false,0,stage.animalWeather);
   stage.finishFrame();
   const stunDraws=inspectDrawn();
   const stun=snakeA2Pose(wood.snake);
   return {frames,draws,legacy,wrongImage,nonA2Frames,maxDraws,validHeads,opaque,
    phases:[...phases],sheets:[...sheets],stun,stunDraws};
  });
  assert.equal(checks.frames,410);
  assert.equal(checks.draws,411,'A snake must be drawn once per frame; no duplicate head or body');
  assert.equal(checks.legacy,0,'Old v6/v7/v8 snake artwork must never render');
  assert.equal(checks.wrongImage,0,'Unexpected sprite source');
  assert.equal(checks.nonA2Frames,0,'Wrong A2 frame dimensions');
  assert.equal(checks.maxDraws,1);
  assert.equal(checks.stunDraws,1);
  assert.equal(checks.validHeads,410);
  assert.ok(checks.opaque>=8,'The illustrated snake must remain visible during the sequence');
  for(const p of ['alert','windup','strike','recover'])
   assert.ok(checks.phases.includes(p),'Missing playable snake state: '+p);
  assert.ok(checks.sheets.includes('attack'));
  assert.equal(checks.stun.key,'stunned');
  assert.deepEqual(errors,[]);
  if(process.env.CAPTURE_DEMO){
   const dest=path.resolve(process.env.CAPTURE_DEMO);fs.mkdirSync(path.dirname(dest),{recursive:true});
   await page.screenshot({path:dest.replace(/\.webm$/i,'.png')});
  }
  console.log('PASS A2 continuity: one official WebGL sprite per frame, no historic fallback, all phases and collision shapes');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
