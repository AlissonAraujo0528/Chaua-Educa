// Browser regression: a denied orientation lock must never strand the player.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({
   viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,
   userAgent:'Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Mobile Safari/537.36'
  });
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
   window.orientationTrace=[];
   window.landscapeAllowed=false;
   let fullscreen=null;
   Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>fullscreen});
   Element.prototype.requestFullscreen=function(){
    window.orientationTrace.push('fullscreen');
    fullscreen=this;
    document.dispatchEvent(new Event('fullscreenchange'));
    return Promise.resolve();
   };
   document.exitFullscreen=()=>{
    window.orientationTrace.push('exit');fullscreen=null;document.dispatchEvent(new Event('fullscreenchange'));return Promise.resolve();
   };
   Object.defineProperty(screen,'orientation',{configurable:true,value:{
    lock:async orientation=>{
     window.orientationTrace.push('lock:'+orientation);
     if(!window.landscapeAllowed)throw Error('simulated unsupported orientation lock');
    },
    unlock:()=>window.orientationTrace.push('unlock')
   }});
  });
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  await page.locator('#inputPlayer').fill('Voo Mobile');
  await page.locator('#btnStart').click();
  await page.waitForFunction(()=>document.querySelector('#app').classList.contains('in-flight'));
  const flight=await page.evaluate(()=>({
   trace:window.orientationTrace,
   toast:document.querySelector('#toast').textContent,
   hint:document.querySelector('.orientation-hint').textContent
  }));
  assert.deepEqual(flight.trace,['fullscreen','lock:landscape']);
  assert.match(flight.toast,/rota[cç][aã]o autom[aá]tica/);
  assert.ok(flight.hint.includes('virar o celular'));
  // Re-enter fullscreen using the pause flow in the same flight.
  await page.evaluate(async()=>{const {game}=await import('/js/script.js');game.score=37;game.y=320;game.vy=0;game.entities=[];game.nextSpawn=Infinity;game.invincible=99;window.landscapeAllowed=true;});
  await page.locator('#hud .fullscreen-toggle').click();
  await page.locator('#pause-dialog .fullscreen-toggle').click();
  await page.waitForFunction(()=>window.orientationTrace.filter(s=>s==='lock:landscape').length===2);
  await page.setViewportSize({width:844,height:390});
  const paused=await page.evaluate(async()=>{const {game}=await import('/js/script.js');return [game.state,game.score];});
  assert.deepEqual(paused,['paused',37]);
  const resumed=await page.evaluate(async()=>{const {game}=await import('/js/script.js');document.querySelector('#resume-button').click();return [game.state,game.score,innerWidth>innerHeight];});
  assert.deepEqual(resumed,['countdown',37,true]);
  // Simulate the home action even though the top bar is hidden in flight.
  await page.evaluate(()=>document.querySelector('.brand').click());
  await page.waitForFunction(()=>!document.querySelector('#app').classList.contains('in-flight'));
  const trace=await page.evaluate(()=>window.orientationTrace);
  assert.deepEqual(trace,['fullscreen','lock:landscape','exit','fullscreen','lock:landscape','unlock','exit']);
  assert.deepEqual(errors,[]);
  console.log('PASS denied landscape lock, mobile fullscreen re-entry, preserved score and landscape resume');
  await context.close();
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
