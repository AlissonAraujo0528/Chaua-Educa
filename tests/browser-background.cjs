const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const root=process.env.GAME_URL||'http://127.0.0.1:5501/',out='test-results/background';
async function scene(browser,viewport){
 const page=await browser.newPage({viewport,deviceScaleFactor:2}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.frameForTest=requestAnimationFrame.bind(window);window.requestAnimationFrame=()=>0;
 });
 await installWebglHarness(page);
 await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
 await page.goto(root,{waitUntil:'networkidle'});
 await page.evaluate(async()=>{
  const {images}=await import('/js/assets.mjs');
  const canvas=document.createElement('canvas');
  canvas.style.cssText='position:fixed;inset:0;width:100vw;height:100vh';
  document.body.replaceChildren(canvas);
  const {renderer,stage,extractRGBA,hashRGBA}=await window.createTestWebglRenderer(canvas,{width:innerWidth*2,height:innerHeight*2,background:true});
  renderer.resize();
  const drawBg=(time,distance,stageIdx,home,reduced,mix=1,decoration=renderer.decoration)=>{
   stage.beginFrame(renderer.w,renderer.h,renderer.dpr);
   stage.drawBackground(time,distance,stageIdx,home,reduced,mix,0,0,0,0,null,250,null,decoration);
   stage.finishFrame();
  };
  window.backgroundTest={renderer,stage,extractRGBA,hashRGBA,images,drawBg};
 });
 return {page,errors};
}
async function pixels(browser){
 const summaries=[];
 for(const viewport of [{width:1440,height:960},{width:390,height:844},{width:844,height:390}]){
  const {page,errors}=await scene(browser,viewport);
  const summary=await page.evaluate(async()=>{
   const {renderer:r,stage,extractRGBA,images,drawBg}=window.backgroundTest;
   const {Game}=await import('/js/engine.mjs');
   const game=new Game();game.state='countdown';
   r.game(game,false);
   const cases=[
    [0,1,0,false,false],[1,.4,44,false,false],
    [2,0,0,false,false],[2,.5,44,false,false],[2,1,44,false,false],
    [2,1,89,false,false],[3,0,44,false,false],[3,.5,89,false,false],
    [3,1,44,false,false],[0,1,89,true,false],[2,1,89,false,true]
   ];
   let maximum=0,transitionSamples=0,opaqueCount=0;
   for(const quality of ['high','low']){
    r.setQuality(quality);
    for(const [stageIdx,mix,time,home,reduced] of cases){
     drawBg(time,7000+time*275,stageIdx,home,reduced,mix);
     const a=extractRGBA(r.canvas.width,r.canvas.height);
     drawBg(time,7000+time*275,stageIdx,home,reduced,mix);
     const b=extractRGBA(r.canvas.width,r.canvas.height);
     for(let i=0;i<a.length;i++)maximum=Math.max(maximum,Math.abs(a[i]-b[i]));
     if(mix<1&&!home&&!reduced){
      drawBg(time,7000+time*275,stageIdx,home,reduced,1);
      const steady=extractRGBA(r.canvas.width,r.canvas.height);
      let diff=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-steady[i])>4)diff++;
      if(diff>0)transitionSamples++;
     }
     for(let i=3;i<a.length;i+=4096)if(a[i]>200)opaqueCount++;
    }
   }
   const forest=images.get('forest');images.delete('forest');
   try{
    drawBg(44,1500,2,false,false,1);
    const a=extractRGBA(r.canvas.width,r.canvas.height);
    drawBg(44,1500,2,false,false,1);
    const b=extractRGBA(r.canvas.width,r.canvas.height);
    for(let i=0;i<a.length;i++)maximum=Math.max(maximum,Math.abs(a[i]-b[i]));
   }finally{images.set('forest',forest);}
   const texCount=()=>stage.textures.sources.size+stage.textures.gradients.size+stage.textures.baked.size;
   return {maximum,transitionSamples,opaqueCount,textures:texCount(),childEdits:stage.lastFrameChildEdits};
  });
  assert.equal(summary.maximum,0,'stable, home and reduced-motion paths must remain WebGL pixel exact');
  assert.ok(summary.transitionSamples>0,'crossfade background mix must differ from steady stage');
  assert.ok(summary.opaqueCount>0,'background must render opaque pixels');
  // Resize and quality changes must keep GPU textures bounded without leaking scene graph nodes.
  const baseline=summary.textures;
  assert.ok(baseline<80,`unexpectedly high baseline texture count: ${baseline}`);
  for(let cycle=0;cycle<10;cycle++){
   const vp=cycle%2?{width:390,height:844}:{width:1000,height:700};
   await page.setViewportSize(vp);
   const healthy=await page.evaluate((limit)=>{
    const {renderer:r,stage,drawBg}=window.backgroundTest;
    r.resize();
    drawBg(44,9000,2,false,false,1);
    const count=stage.textures.sources.size+stage.textures.gradients.size+stage.textures.baked.size;
    return r.canvas.width>0&&count<=limit&&stage.lastFrameChildEdits===0;
   },baseline);
   assert.equal(healthy,true,`resize cycle ${cycle} leaked nodes or textures`);
  }
  assert.equal(await page.evaluate((limit)=>{
   const {renderer:r,stage,drawBg}=window.backgroundTest;
   r.setQuality('low');drawBg(44,9000,2,false,false,1);
   const lowW=r.canvas.width;
   r.setQuality('high');drawBg(44,9000,2,false,false,1);
   const count=stage.textures.sources.size+stage.textures.gradients.size+stage.textures.baked.size;
   return r.canvas.width>lowW&&stage.lastFrameChildEdits===0&&count<=limit;
  },baseline),true,'quality toggle must restore backing size cleanly without child edits');
  await page.screenshot({path:path.join(out,'scene-'+summaries.length+'.png')});
  assert.deepEqual(errors,[]);summaries.push({viewport,...summary});await page.close();
 }
 console.log(JSON.stringify(summaries));
 console.log('PASS WebGL background: exact determinism, seasonal crossfades, missing-forest resilience and bounded GPU caches.');
}
async function benchmark(browser){
 const results=[];
 for(const config of [
  {name:'desktop-translucent',viewport:{width:1440,height:960},stage:2},
  {name:'mobile-translucent',viewport:{width:390,height:844},stage:2},
  {name:'desktop-opaque-control',viewport:{width:1440,height:960},stage:0}
 ]){
  const {page,errors}=await scene(browser,config.viewport);
  const metrics=await page.evaluate(async({stageIdx})=>{
   const {renderer:r,drawBg,extractRGBA}=window.backgroundTest;
   let start=0,last=0,firstPaint=null,frames=[];
   const {Game}=await import('/js/engine.mjs');const game=new Game();game.state='countdown';
   const preparing=performance.now();r.game(game,false);extractRGBA(1,1);
   const preparation=performance.now()-preparing;
   return await new Promise(resolve=>{function draw(now){
    start||=now;const elapsed=(now-start)/1000,t=performance.now();
    drawBg(30+elapsed,4000+elapsed*275,stageIdx,false,false,1);
    extractRGBA(1,1);const paint=performance.now()-t;
    firstPaint??=paint;
    if(elapsed>.5&&last)frames.push({dt:now-last,paint});last=now;
    if(elapsed<4)window.frameForTest(draw);
    else{
     const pct=(values,p)=>[...values].sort((a,b)=>a-b)[Math.floor((values.length-1)*p)];
     resolve({fps:1000*frames.length/frames.reduce((s,f)=>s+f.dt,0),interval95:pct(frames.map(f=>f.dt),.95),paint50:pct(frames.map(f=>f.paint),.5),paint95:pct(frames.map(f=>f.paint),.95),firstPaint,preparation});
    }
   }window.frameForTest(draw);});
  },{stageIdx:config.stage});
  assert.deepEqual(errors,[]);const result={scenario:config.name,...metrics};
  results.push(result);console.log(JSON.stringify(result));await page.close();
 }
 fs.writeFileSync(path.join(out,'benchmark.json'),JSON.stringify(results,null,2));
}
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const browser=await launchChromium();
 try{if(process.argv.includes('--benchmark'))await benchmark(browser);else await pixels(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
