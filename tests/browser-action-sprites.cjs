// Real production sprite QA on WebGL. Never fabricate substitute images for shipped art.
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 const browser=await launchChromium();
 try{
 for(const viewport of [{width:1200,height:720},{width:390,height:844}]){
  const page=await browser.newPage({viewport,deviceScaleFactor:1}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  const result=await page.evaluate(async()=>{
   const sheets=await import('/js/action-sheets.mjs');
   const a2=await import('/js/snake-a2.mjs');
   const c=document.createElement('canvas');c.width=1100;c.height=720;
   c.style.cssText='position:fixed;inset:0;width:1100px;height:720px';
   document.body.replaceChildren(c);
   const {stage,extractRGBA}=await window.createTestWebglRenderer(c,{width:1100,height:720,background:false});
   const keys=await sheets.preloadActionSheets();
   const required=['parrot-flight','parrot-impact','hawk-flight','hawk-stunned'];
   const ready=required.every(key=>sheets.hasActionSheet(key));
   const obsolete=['snake-strike','snake-stunned'].some(key=>sheets.hasActionSheet(key));

   stage.beginFrame(1100,720,1);
   stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
   stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
   stage.drawSnake(stage.snakePool.acquire(),{id:2,kind:'wood',x:200,top:100,bottom:440,snake:{phase:'striking',phaseAge:.15,age:3}},false,0,3,false,0,stage.animalWeather);
   stage.drawSnake(stage.snakePool.acquire(),{id:3,kind:'wood',x:440,top:100,bottom:440,snake:{phase:'retreat',retreat:true,dazed:true,retreatTime:.34}},false,0,3,false,0,stage.animalWeather);
   stage.drawHawk(stage.hawkPool.acquire()._slot,{id:4,kind:'hawk',x:760,y:200,warning:0,phase:'crossing'},2,false,0,0,false,0,stage.animalWeather);
   stage.drawHawk(stage.hawkPool.acquire()._slot,{id:5,kind:'hawk',x:920,y:340,warning:0,retreat:true,dazed:true,retreatTime:.25},2,false,0,0,false,0,stage.animalWeather);
   stage.drawBirdLayer({x:250,y:570,scale:1,wing:.7,time:1},stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false);
   stage.finishFrame();
   const firstPass=extractRGBA(1100,720);
   let painted=0;for(let i=3;i<firstPass.length;i+=4)if(firstPass[i]>25)painted++;

   stage.beginFrame(1100,720,1);
   stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
   stage.drawBirdLayer({x:500,y:570,scale:1,defeated:true,impactProgress:.65,time:2},stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false);
   stage.finishFrame();
   const impactPass=extractRGBA(1100,720);
   for(let i=3;i<impactPass.length;i+=4)if(impactPass[i]>25)painted++;
   const opaqueHorizontalBounds=(image,cell,frame)=>{
    const columns=image.width/cell;
    const sx=frame%columns*cell,sy=Math.floor(frame/columns)*cell;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=cell;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,sx,sy,cell,cell,0,0,cell,cell);
    const {data}=ctx.getImageData(0,0,cell,cell);
    let left=cell,right=-1;
    for(let y=0;y<cell;y++)for(let x=0;x<cell;x++)if(data[(y*cell+x)*4+3]>128){
     left=Math.min(left,x);right=Math.max(right,x);
    }
    return {left,width:right-left+1};
   };
   const {actionSheets}=await import('/js/action-sheets.mjs');
   const biteBounds=[0,1].map(i=>opaqueHorizontalBounds(actionSheets.get('parrot-bite'),256,i));
   const glideWidth=opaqueHorizontalBounds(actionSheets.get('parrot-flight'),256,3).width;
   if(biteBounds.some(b=>Math.abs(b.width-glideWidth)>4)||Math.abs(biteBounds[0].left-biteBounds[1].left)>2)
    throw Error(`Bite scale or anchor jumps: ${JSON.stringify(biteBounds)} vs. ${glideWidth} pixels`);
   const hawkFlight=opaqueHorizontalBounds(actionSheets.get('hawk-flight'),320,0);
   const hawkStrike=Array.from({length:4},(_,i)=>opaqueHorizontalBounds(actionSheets.get('hawk-strike'),320,i));
   if(hawkStrike.some(bounds=>Math.abs(bounds.width-hawkFlight.width)>hawkFlight.width*.12))
    throw Error(`Hawk strike scale jumps: ${JSON.stringify({hawkFlight,hawkStrike})}`);
   if(Math.abs(hawkStrike[0].left-hawkFlight.left)>6)
    throw Error(`Hawk windup shifts the beak: ${JSON.stringify({hawkFlight,hawkStrike})}`);
   return {ready,a2:a2.isSnakeA2Ready(),obsolete,keys:keys.length,painted,hawkFlight,hawkStrike};
  });
  assert.equal(result.ready,true,'Genuine bird/hawk sheets missing');
  assert.equal(result.a2,true,'Official A2 snake not ready');
  assert.equal(result.obsolete,false,'Unused alternative snake sheets were still preloaded');
  assert.equal(result.keys,6);
  assert.ok(result.painted>15000,'Characters not rendered in WebGL');
  assert.deepEqual(errors,[]);
  const folder='test-results/action-sprites';fs.mkdirSync(folder,{recursive:true});
  const file=path.join(folder,'official-'+viewport.width+'.png');
  await page.screenshot({path:file});
  console.log('PASS REAL_SPRITES '+JSON.stringify({viewport,...result,file}));
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
