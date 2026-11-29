const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await launchChromium();
 try{
  const page=await browser.newPage({viewport:{width:960,height:640}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({body:'',contentType:'text/javascript'}));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  const diffs=await page.evaluate(async()=>{
   const {images}=await import('/js/assets.mjs');
   const canvas=document.createElement('canvas');canvas.width=960;canvas.height=640;
   document.body.replaceChildren(canvas);
   const {stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:960,height:640,background:true});
   const atlas=images.get('season-backgrounds');
   const w=atlas.naturalWidth,h=atlas.naturalHeight,cellW=w/2,cellH=Math.floor(h/2);
   const ref=document.createElement('canvas');ref.width=960;ref.height=640;
   const rctx=ref.getContext('2d',{willReadFrequently:true});
   const results=[];
   for(let id=0;id<4;id++){
    rctx.clearRect(0,0,960,640);
    rctx.drawImage(atlas,(id%2)*cellW,id<2?0:h-cellH,cellW,cellH,0,0,960,640);
    const refData=rctx.getImageData(0,0,960,640).data;
    stage.beginFrame(960,640,1);
    stage.seasonalLayer.draw(atlas,{from:id,to:id,mix:1},0,0,960,640);
    stage.finishFrame();
    const glData=extractRGBA(960,640);
    let maxDiff=0,totalDiff=0;
    for(let i=0;i<refData.length;i+=4){
     for(let c=0;c<3;c++){const d=Math.abs(glData[i+c]-refData[i+c]);if(d>maxDiff)maxDiff=d;totalDiff+=d;}
    }
    results.push({id,maxDiff,meanDiff:Number((totalDiff/(refData.length*.75)).toFixed(3))});
   }
   return results;
  });
  for(const r of diffs){
   assert.ok(r.maxDiff<=16,`Season ${r.id} drifted by ${r.maxDiff}`);
   assert.ok(r.meanDiff<1,`Season ${r.id} mean drift too high: ${r.meanDiff}`);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS WebGL seasonal parity:',diffs);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
