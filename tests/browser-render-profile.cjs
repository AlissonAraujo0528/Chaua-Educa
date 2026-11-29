const assert=require('node:assert/strict');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');

(async()=>{
 const browser=await launchChromium();
 try{
  for(const viewport of [{width:1440,height:960},{width:390,height:844},{width:844,height:390}]){
   const page=await browser.newPage({viewport,deviceScaleFactor:2}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await installWebglHarness(page);
   await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
   await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
   const result=await page.evaluate(async()=>{
    const {Game}=await import('/js/engine.mjs'),{advanceSnake}=await import('/js/animals.mjs');
    const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;inset:0;width:100vw;height:100vh';document.body.append(canvas);
    const {renderer:r,stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:innerWidth*2,height:innerHeight*2,background:true});
    r.resize();
    const g=new Game({seed:104});g.state='playing';g.y=300;g.elapsed=50;g.sceneTime=50;g.stageAge=10;
    const wood={id:1,kind:'wood',x:400,top:120,bottom:450,variant:'plain',snake:{age:0}};
    advanceSnake(wood,.4,g.x);g.entities=[wood];
    g.particles=Array.from({length:40},(_,i)=>({x:100+i*4,y:280,life:.5,maxLife:1,color:'#ffd180',spark:true}));
    const checks=[];
    const check=(condition,message)=>{if(!condition)throw Error(message);};
    const pixels=()=>extractRGBA(r.canvas.width,r.canvas.height);
    const identical=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);
    const sceneFingerprint=()=>JSON.stringify({
     particles:stage.gameplayPuffLayer.count+stage.gameplayChipLayer.count+stage.gameplaySplinterLayer.count+stage.gameplaySpritePool.count,
     dust:stage.dustLayer.count,
     fgRain:stage.fgRainLayer.count,
     bgRain:stage.bgRainLayer.count,
     bgSnow:stage.bgSnowLayer.count,
     fgSnow:stage.fgSnowLayer.count,
     trees:stage.treePairPool.count,
     snakes:stage.snakePool.count,
     bird:{visible:stage.birdHolder.visible,x:stage.birdHolder.position.x,y:stage.birdHolder.position.y}
    });
    const effectLoad=()=>stage.gameplayPuffLayer.count+stage.gameplayChipLayer.count+stage.gameplaySplinterLayer.count+stage.gameplaySpritePool.count+stage.dustLayer.count+stage.fgRainLayer.count+stage.bgRainLayer.count+stage.bgSnowLayer.count+stage.fgSnowLayer.count;
    // Pixel parity for presets and matching independent settings.
    for(const mode of ['high','low'])for(let stageId=0;stageId<4;stageId++)for(const reduced of [false,true]){
     g.stage=stageId;r.setQuality(mode);r.game(g,reduced,50);const before=pixels();
     r.setVisualProfile({resolution:mode,decoration:mode});r.game(g,reduced,50);
     check(identical(before,pixels()),`preset parity: ${mode}/${stageId}/${reduced}`);
    }
    // Auto Low is resolution-only: its pixels and scene must match the full-
    // effects profile at exactly the same low backing resolution.
    for(let stageId=0;stageId<4;stageId++)for(const reduced of [false,true]){
     g.stage=stageId;
     r.setAutomaticQuality('low');r.game(g,reduced,50);
     const auto=pixels();
     check(r.quality==='low'&&r.resolution==='low'&&r.decoration==='high','automatic downgrade must preserve decoration');
     r.setVisualProfile({resolution:'low',decoration:'high'});r.game(g,reduced,50);
     check(identical(auto,pixels()),`Automatic low full-effects pixel parity: ${stageId}/${reduced}`);
    }
    r.setAutomaticQuality('high');
    check(r.quality==='high'&&r.resolution==='high'&&r.decoration==='high','automatic restore must keep all effects');
    r.setQuality('low');
    check(r.quality==='low'&&r.resolution==='low'&&r.decoration==='low','manual Low still reduces decoration');
    r.setQuality('high');
    check(r.quality==='high'&&r.resolution==='high'&&r.decoration==='high','manual High still restores decoration');

    // Resolution changes must preserve the logical WebGL scene graph counts and placement;
    // only the backing pixel buffer dimensions may differ.
    g.stage=2;g.distance=14900;const gameBefore=JSON.stringify(g);
    for(const decoration of ['high','low']){
     const draw=resolution=>{r.setVisualProfile({resolution,decoration});r.game(g,false,50);return sceneFingerprint();};
     const high=draw('high'),highSize=r.canvas.width*r.canvas.height;
     const low=draw('low'),lowSize=r.canvas.width*r.canvas.height;
     check(high===low,`resolution changed decoration or geometry: ${decoration}`);
     check(lowSize<highSize,'resolution did not reduce backing pixels');
     checks.push({decoration,highPixels:highSize,lowPixels:lowSize});
    }
    check(JSON.stringify(g)===gameBefore,'render profile mutated simulation');
    // Decoration alone must not resize the backing canvas, even at DPR 2.
    r.setVisualProfile({resolution:'high',decoration:'high'});
    const width=r.canvas.width,height=r.canvas.height;
    r.setVisualProfile({decoration:'low'});
    check(r.canvas.width===width&&r.canvas.height===height,'decoration changed resolution');
    r.game(g,false,50);const sparse=effectLoad();
    r.setVisualProfile({decoration:'high'});r.game(g,false,50);
    check(effectLoad()>sparse,`decoration control did not restore full effects (${sparse} -> ${effectLoad()})`);
    // Existing preset selection must restore both axes after experimentation.
    for(const mode of ['high','low']){
     r.setQuality(mode);r.setVisualProfile({decoration:mode==='high'?'low':'high'});r.setQuality(mode);
     check(r.resolution===mode&&r.decoration===mode,`preset did not reset both axes: ${mode}`);
    }
    return {checks,baseline:false};
   });
   assert.deepEqual(errors,[]);console.log('PASS independent resolution/decoration:',viewport,result);await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
