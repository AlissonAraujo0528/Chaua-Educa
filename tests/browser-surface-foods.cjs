const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
fs.mkdirSync('test-results',{recursive:true});

(async()=>{
 const browser=await launchChromium();
 try{
  const page=await browser.newPage({viewport:{width:820,height:1500}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({body:'',contentType:'text/javascript'}));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  const foodPixels=await page.evaluate(async()=>{
   const {FOODS}=await import('/js/foods.mjs');
   const canvas=document.createElement('canvas');canvas.width=768;canvas.height=1440;
   canvas.style.cssText='background:#d6e3c9';
   document.body.replaceChildren(canvas);
   const {stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:768,height:1440,background:false});
   stage.beginFrame(768,1440,1);
   stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
   let id=1;
   for(const food of FOODS)for(let f=0;f<4;f++){
    stage.drawPickup({id:id++,kind:'fruit',variety:food.slot,x:260+f*128,y:food.slot*116+62},f/7,true,false,0,0);
   }
   stage.finishFrame();
   window.surfaceProof={stage,extractRGBA};
   const data=extractRGBA(768,1440);
   let opaque=0;for(let i=3;i<data.length;i+=4)if(data[i]>20)opaque++;
   return opaque;
  });
  assert.ok(foodPixels>40000,'WebGL fruits must render opaque artwork across all 12 varieties');
  await page.screenshot({path:'test-results/verify-foods.png'});

  const trunkPixels=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=768;canvas.height=500;
   document.body.replaceChildren(canvas);
   const {stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:768,height:500,background:true});
   stage.beginFrame(768,500,1);
   stage.drawBackground(0,0,0,false,true,1,0,0,0,0,null);
   stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
   for(let i=0;i<4;i++){
    const p=stage.treePairPool.acquire();
    stage.renderLivingSide(p.upper,undefined,{x:140+i*160,y:210,upper:true,width:110,length:250,variant:i,snow:.5,rain:.4});
    stage.renderLivingSide(p.lower,undefined,{x:140+i*160,y:290,upper:false,width:110,length:250,variant:i,snow:.5,rain:.4});
   }
   stage.finishFrame();
   const data=extractRGBA(768,500);
   let nonZero=0;for(let i=3;i<data.length;i+=4)if(data[i]>200)nonZero++;
   return nonZero;
  });
  assert.ok(trunkPixels>100000,'WebGL trunks failed to render');
  await page.screenshot({path:'test-results/verify-trunks.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS WebGL surface foods and trunks:',{foodPixels,trunkPixels});
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
