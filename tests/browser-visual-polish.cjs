const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const playwright=require('playwright');
const {resolveChromiumPath,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const browserName=process.env.POLISH_BROWSER||'chromium';
(async()=>{
 const browser=await playwright[browserName].launch({executablePath:browserName==='chromium'?resolveChromiumPath():undefined,args:browserName==='chromium'?['--no-sandbox']:[]});
 const out='test-results/visual-polish';await fs.mkdir(out,{recursive:true});
 const report=[];
 try{
  for(const [width,height] of [[1366,768],[844,390],[390,844]]){
   const page=await browser.newPage({viewport:{width,height}}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await installWebglHarness(page);
   await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({body:'',contentType:'text/javascript'}));
   await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
   await page.evaluate(async()=>{
    const {Game}=await import('/js/engine.mjs');
    const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;inset:0;width:100vw;height:100vh';document.body.replaceChildren(canvas);
    const {renderer,stage,hashRGBA}=await window.createTestWebglRenderer(canvas,{width:innerWidth,height:innerHeight,background:true});
    window.r=renderer;window.__stage=stage;window.__hashRGBA=hashRGBA;
    window.g=new Game({seed:104});
    g.state='playing';g.y=320;g.stageAge=5;g.elapsed=300;g.sceneTime=300;
   });
   for(const [weather,attackType] of [['summer','frontal'],['rain','alto'],['winter','varredura']])for(const profile of ['high','low','reduced']){
    const result=await page.evaluate(async({weather,attackType,profile})=>{
     const [{setWeatherMode},{snakeAttack}]=await Promise.all([import('/js/weather.mjs'),import('/js/attack-patterns.mjs')]);
     setWeatherMode(weather);r.decoration=profile==='low'?'low':'high';const reduced=profile==='reduced';
     g.sceneTime+=.016;g.surfaceWeather={snow:weather==='winter'?.6:0,wet:weather==='rain'?1:0,drip:weather==='rain'?.7:0};
     g.entities=[{id:7,kind:'wood',x:485,top:190,bottom:540,variant:'branch',snake:{kind:'snake',attackType,phase:'striking',phaseAge:snakeAttack({attackType}).strike*.2,age:3}},
      {id:20,kind:'hawk',x:g.x+145,y:g.y+36,warning:0,phase:'crossing',age:3}];
     g.pepper=2;
     r.game(g,reduced);
     const stage=window.__stage;
     if(!stage.hawkPool.count||!stage.snakePool.count)throw Error('Predator art was removed');
     if(stage.warningsPool||stage.birdTurboGfx)throw Error('Obsolete arrows or flames in the live scene');
     if(stage.pepperTrail.visible===reduced||stage.pepperTrail.parent!==stage.birdHolder)
      throw Error('Turbo trail was not attached to the bird');
     if(!reduced&&(stage.pepperTrail.x>=-50||stage.pepperTrail.anchor.x!==1))
      throw Error('Turbo trail extends in front of the tail');
     const hash=()=>window.__hashRGBA(r.canvas.width,r.canvas.height);
     const before=await hash();r.game(g,reduced);const after=await hash();
     if(before!==after)throw Error('Paused production scene changed pixels');
     const travel={...r.weatherMotion.travel};g.speed+=200;r.game(g,reduced);
     if(JSON.stringify(travel)!==JSON.stringify(r.weatherMotion.travel))throw Error('Weather moved without scene time advancing');
     g.speed-=200;r.game(g,reduced);
     return {weather,attackType,profile,pausedHash:before};
    },{weather,attackType,profile});
    await page.screenshot({path:`${out}/${browserName}-${width}x${height}-${weather}-${profile}.png`});
    report.push({width,height,...result});
   }
   assert.deepEqual(errors,[]);await page.close();
  }
  await fs.writeFile(`${out}/${browserName}-report.json`,JSON.stringify(report,null,2));
  console.log('PASS visual polish',browserName,report.length,'production frames, predator art and paused pixels');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
