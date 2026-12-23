const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const OUT='test-results/climate-v3';
fs.mkdirSync(OUT,{recursive:true});
(async()=>{
 const browser=await launchChromium();
 try{
  for(const [mode,width,height] of [['aventura',1366,638],['tranquilo',390,844]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await installWebglHarness(page);
   await page.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({contentType:'text/javascript',body:''}));
   await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
   await page.evaluate(async(mode)=>{
    const [{Game},{setWeatherMode}]=await Promise.all([
     import('/js/engine.mjs'),import('/js/weather.mjs')
    ]);
    setWeatherMode('auto');
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;inset:0;width:100vw;height:100vh';
    document.body.replaceChildren(canvas);
    const {renderer,stage}=await window.createTestWebglRenderer(canvas,{width:innerWidth,height:innerHeight});
    window.renderer=renderer;window.stage=stage;
    window.game=new Game({seed:104});game.state='playing';game.mode=mode;
    game.stage=3;game.stageAge=12;game.distance=28000;game.score=560;
    game.y=320;game.sceneTime=42;game.nextSpawn=Infinity;
    game.entities=[{kind:'wood',id:111,x:500,top:155,bottom:490,variant:'plain'},
      {kind:'wood',id:112,x:830,top:155,bottom:490,variant:'plain'}];
   },mode);
   for(const [name,progress,id] of [['spring',.10,0],['summer',.34,1],['autumn',.56,2],['winter',.84,3]]){
    const data=await page.evaluate(async({progress})=>{
     const [{climateReferenceSeconds},{journeySeason},{journeyRain},{winterAmount}]=await Promise.all([
      import('/js/climate-progress.mjs'),import('/js/seasons.mjs'),
      import('/js/weather.mjs'),import('/js/living-motion.mjs')
     ]);
     game.elapsed=climateReferenceSeconds(game.mode,game.seed)*progress;
     game.sceneTime=42+game.elapsed;
     renderer.game(game,false);
     const season=journeySeason(game);
     return {
      season,progress,score:game.score,distance:game.distance,
      rain:journeyRain(game),snow:winterAmount(game),
      parallaxPlanes:stage.parallaxLayer?.container?.visible
       ?[stage.parallaxLayer.farA,stage.parallaxLayer.midA,stage.parallaxLayer.floorA].filter(p=>p.visible).length
       :(stage.seasonalLayer.frames?.length||0),
      backdrop:stage.backdropKind,width:renderer.w,height:renderer.h
     };
    },{progress,id});
    assert.equal(data.season.to,id,name+' season index mismatch');
    assert.equal(data.season.from,id,name+' scene not fully established');
    assert.equal(data.score,560);assert.equal(data.distance,28000);
    assert.equal(data.backdrop,'parallax','parallax backdrop not active');
    assert.equal(data.parallaxPlanes,3,'parallax planes missing');
    assert.ok(data.width>0&&data.height>0,'empty canvas');
    if(name==='winter'){assert.equal(data.snow,1);assert.equal(data.rain,0)}
    if(name==='autumn')assert.ok(data.rain>.75);
    if(name==='summer')assert.equal(data.snow,0);
    await page.screenshot({path:path.join(OUT,mode+'-'+name+'.png')});
    console.log('CLIMATE_V3_SCENE '+JSON.stringify({mode,name,...data}));
   }
   assert.deepEqual(errors,[],'browser errors in '+mode);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
