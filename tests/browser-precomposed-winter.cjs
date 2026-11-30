const assert=require('node:assert/strict');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');

(async()=>{
 const browser=await launchChromium();
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
  const url=new URL(process.env.GAME_URL||'http://127.0.0.1:5501/');
  url.searchParams.set('perf-test','1');
  url.searchParams.set('perf-ab','pixi-webgl-winter');
  url.searchParams.set('perf-winter','eager');
  url.searchParams.set('clima','winter');
  await page.goto(url.toString(),{waitUntil:'domcontentloaded'});
  const result=await page.evaluate(async()=>{
   const [{ASSET_PATHS,images,loadAssets},{PRECOMPOSED_SNOW_ACTIVE,PRECOMPOSED_SNOW_COMPACT_STAGES,precomposedSnowStage,winterCapKey,winterStageKey},{resolveWinterCapArt},{WINTER_CAP_ART}]=await Promise.all([
    import('/js/assets.mjs'),import('/js/precomposed-winter.mjs'),import('/js/tree-art.mjs'),import('/js/winter-cap-data.mjs')]);
   await loadAssets();
   const prefix=PRECOMPOSED_SNOW_COMPACT_STAGES?'winter-caps-stage-':'winter-caps-';
   const keys=Object.keys(ASSET_PATHS).filter(k=>k.startsWith(prefix));
   const expectedKeys=PRECOMPOSED_SNOW_COMPACT_STAGES?(WINTER_CAP_ART.stagePages||[]).filter(Boolean).length:WINTER_CAP_ART.pages.length;
   const canvas=document.createElement('canvas');canvas.width=1500;canvas.height=800;
   const {stage,extractRGBA,dispose}=await window.createTestWebglRenderer(canvas,{width:1500,height:800,background:false});
   const results=[];
   try{
    stage.warmup();
    for(const snow of [0,.06,.22,.5,.8,1]){
     stage.beginFrame(1500,800,1);
     stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
     const sideView=stage.treePairPool.acquire().lower;
     stage.renderLivingSide(sideView,undefined,{x:250,y:80,width:145,length:800,variant:1,snow});
     stage.finishFrame();
     const pixels=extractRGBA(1500,800);
     let visible=0;
     for(let y=0;y<420;y++)for(let x=180;x<380;x++)if(pixels[(y*1500+x)*4+3]>120)visible++;
     results.push({snow,stage:precomposedSnowStage(snow),capVisible:sideView.cap.visible,visible});
    }
    stage.beginFrame(1500,800,1);
    stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
    const sideView=stage.treePairPool.acquire().lower;
    stage.renderVariantSide(sideView,undefined,{x:700,y:120,upper:false,kind:'hollow',snow:.5,rain:0,visibleReach:1000});
    stage.finishFrame();
    const snowStage=precomposedSnowStage(.5);
    const cap=resolveWinterCapArt(null,'special',snowStage,1);
    const expectedImg=cap?.image||images.get(PRECOMPOSED_SNOW_COMPACT_STAGES?winterStageKey(snowStage):winterCapKey(snowStage));
    const snowySpecial=!!(sideView.visible&&sideView.cap.visible&&expectedImg&&sideView.cap.texture.source===stage.textures.entry(expectedImg).source);
    const anchored=sideView.position.y===120&&sideView.cap.position.y<0;
    return {
     snowySpecial,anchored,active:PRECOMPOSED_SNOW_ACTIVE,
     keys:keys.length,expectedKeys,
     loaded:keys.filter(k=>images.has(k)).length,
     results
    };
   }finally{dispose();}
  });
  assert.deepEqual(errors,[]);
  assert.equal(result.active,true);
  assert.equal(result.keys,result.expectedKeys);
  assert.equal(result.loaded,result.expectedKeys);
  assert.ok(result.results.every(x=>x.capVisible&&x.visible>2000),'all winter stages render visible WebGL art');
  assert.equal(result.snowySpecial,true,'the intact special tree uses the precomposed winter stage texture');
  assert.equal(result.anchored,true,'snow extends above the unchanged wood anchor');
  console.log('TEST_C_PRECOMPOSED_PASS '+JSON.stringify(result));
  await page.close();

  const view=await browser.newPage({viewport:{width:1280,height:720}});
  try{
   await installWebglHarness(view);
   await view.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({contentType:'text/javascript',body:''}));
   const sceneUrl=new URL(url);
   sceneUrl.searchParams.set('perf-test','1');
   sceneUrl.searchParams.set('perf-ab','pixi-webgl-winter');
   await view.goto(sceneUrl.toString(),{waitUntil:'domcontentloaded'});
   const winterCheck=await view.evaluate(async()=>{
    const [{loadAssets},{setActiveProbe}]=await Promise.all([
     import('/js/assets.mjs'),import('/js/perf-hooks.mjs')
    ]);
    await loadAssets();
    const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
    const {stage,extractRGBA,dispose}=await window.createTestWebglRenderer(canvas,{width:1280,height:720,background:false});
    let masks=0;
    setActiveProbe({begin:()=>0,end:name=>{if(name==='render.snowMaskRebuild')masks++;}});
    try{
     stage.warmup();
     const captures=[];
     const renderScene=snow=>{
      stage.beginFrame(1280,720,1);
      stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
      for(let index=0;index<4;index++){
       const x=160+index*315,p=stage.treePairPool.acquire();
       stage.renderLivingSide(p.upper,undefined,{x,y:250,upper:true,width:136,length:220,variant:index,snow});
       stage.renderLivingSide(p.lower,undefined,{x,y:470,width:136,length:220,variant:index,snow});
      }
      stage.finishFrame();
      return extractRGBA(1280,720);
     };
     for(const snow of [.05,.5,.98,1]){
      const first=renderScene(snow);
      const second=renderScene(snow);
      let repeatDiff=0;for(let i=0;i<first.length;i++)if(first[i]!==second[i])repeatDiff++;
      captures.push({snow,repeatDiff,data:first});
     }
     let progressionDiff=0;
     for(let i=0;i<captures[0].data.length;i++)if(captures[0].data[i]!==captures.at(-1).data[i])progressionDiff++;
     return {
      masks,
      maxRepeatDiff:Math.max(...captures.map(c=>c.repeatDiff)),
      progressionDiff
     };
    }finally{setActiveProbe(null);dispose();}
   });
   assert.equal(winterCheck.masks,0,'WebGL winter must never trigger Canvas 2D snow mask rebuilds');
   assert.equal(winterCheck.maxRepeatDiff,0,'repeated WebGL winter renders must be pixel deterministic');
   assert.ok(winterCheck.progressionDiff>5000,'winter accumulation must visually advance from 0.05 to 1.0');
   console.log('WINTER_WEBGL_PASS '+JSON.stringify(winterCheck));
  }finally{await view.close();}

  // Start the real fixed-step flight from the diagnostic panel and verify the exported result.
  const flight=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
  const flightErrors=[];flight.on('pageerror',e=>flightErrors.push(e.message));
  const commit='1234567890abcdef1234567890abcdef12345678';
  url.searchParams.set('perf-test','1');
  url.searchParams.set('perf-replay','1');
  url.searchParams.set('perf-hz','120');
  await flight.route(url=>url.searchParams.has('chaua-build-info'),route=>route.fulfill({
   status:200,headers:{'X-Chaua-Git-Commit':commit}
  }));
  await flight.goto(url.toString(),{waitUntil:'domcontentloaded'});
  await flight.getByRole('button',{name:'Executar voo de referência'}).click();
  await flight.waitForFunction(()=>window.__CHAUA_LAST_LOG__?.replay,{},{timeout:90_000});
  const report=await flight.evaluate(()=>window.__CHAUA_LAST_LOG__);
  assert.deepEqual(flightErrors,[]);
  assert.equal(report.replay.completed,true,JSON.stringify(report.replay));
  assert.equal(report.replay.steps,4949);
  assert.ok(report.climateTimeline.some(item=>item.snow>0&&item.snow<1&&item.snowStage>0));
  assert.deepEqual(report.snowCaps,{rebuilds:0,hits:0,directDraws:0});
  assert.equal(report.match.score,99);
  assert.equal(report.experiments.perfAB,'pixi-webgl-winter');
  assert.equal(report.provenance.gitCommit,commit);
  assert.equal(report.provenance.gitCommitSource,'build');
  assert.equal(report.frameBudget.targetHz,120);
  assert.equal(report.windowTimebase,'flight-seconds');
  assert.ok(report.byTenSecondWindow['20'].frames>0);
  assert.ok(report.device.canvas.every(size=>size>0));
  assert.equal(await flight.locator('dialog[open]').count(),0,'the replay leaves the report controls reachable');
  const [download]=await Promise.all([
   flight.waitForEvent('download'),
   flight.getByRole('button',{name:'Baixar relatório'}).click({timeout:5000})
  ]);
  assert.match(download.suggestedFilename(),/^chaua-perf-dispositivo-.*\.json$/);
  console.log('WINTER_REFERENCE_FLIGHT_PASS '+JSON.stringify(report.replay));
  await flight.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
