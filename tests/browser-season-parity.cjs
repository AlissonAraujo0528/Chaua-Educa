const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const assert=require('node:assert/strict');
const SEASONS=['spring','summer','autumn','winter'];
(async()=>{
 const browser=await launchChromium();
 try{
  const page=await browser.newPage({viewport:{width:960,height:640}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({body:'',contentType:'text/javascript'}));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  const report=await page.evaluate(async seasons=>{
   const results=[];
   for(const [w,h] of [[960,640],[390,844]]){
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    document.body.replaceChildren(canvas);
    const {stage,extractRGBA,dispose}=await window.createTestWebglRenderer(canvas,{width:w,height:h,background:true});
    try{
     for(let id=0;id<seasons.length;id++){
      stage.beginFrame(w,h,1);
      const ok=stage.parallaxLayer.drawParallax({from:id,to:id,mix:1},1200,w,h,{});
      stage.finishFrame();
      const px0=extractRGBA(w,h);
      stage.beginFrame(w,h,1);
      stage.parallaxLayer.drawParallax({from:id,to:id,mix:1},3600,w,h,{});
      stage.finishFrame();
      const px1=extractRGBA(w,h);
      let scrollDiff=0,opaque=0;
      for(let i=0;i<px0.length;i+=16){
       if(px0[i+3]>240)opaque++;
       scrollDiff+=Math.abs(px0[i]-px1[i])+Math.abs(px0[i+1]-px1[i+1])+Math.abs(px0[i+2]-px1[i+2]);
      }
      const farRatio=Math.abs(stage.parallaxLayer.farA.tileScale.x-stage.parallaxLayer.farA.tileScale.y);
      const midRatio=Math.abs(stage.parallaxLayer.midA.tileScale.x-stage.parallaxLayer.midA.tileScale.y);
      results.push({viewport:`${w}x${h}`,season:ok,opaque,scrollDiff,farRatio,midRatio});
     }
    }finally{dispose();}
   }
   return results;
  },SEASONS);
  for(const r of report){
   assert.ok(r.opaque>5000,'Parallax must draw opaque full-bleed backdrop '+JSON.stringify(r));
   assert.ok(r.scrollDiff>1000,'Parallax layers must scroll continuously with flight distance '+JSON.stringify(r));
   assert.ok(r.farRatio<1e-5&&r.midRatio<1e-5,'Cover scaling must preserve aspect ratio cleanly on '+r.viewport);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS WebGL seasonal parallax parity & aspect preservation:',report);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
