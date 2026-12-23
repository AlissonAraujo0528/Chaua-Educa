const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {launchBrowser,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
(async()=>{
 const name=process.env.TREE_BROWSER||'chromium',browser=await launchBrowser(name,{headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[],failed=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',r=>failed.push(`${r.url()} (${r.failure()?.errorText||'failed'})`));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
  // Static art probes jump between snow levels without a flight clock.
   const artUrl=new URL(process.env.GAME_URL||'http://127.0.0.1:5501/');
   artUrl.searchParams.set('perf-test','1');
   artUrl.searchParams.set('perf-ab','pixi-webgl-winter');
   artUrl.searchParams.set('perf-winter','eager');
   await page.goto(artUrl.toString(),{waitUntil:'networkidle'});
  let result;
  try{
   result=await page.evaluate(async()=>{
    const {loadAssets}=await import('/js/assets.mjs');await loadAssets();
    const {TREE_WIDTH}=await import('/js/forest-geometry.mjs');
    const {Texture}=await import('/js/vendor/pixi/pixi-8.6.6.mjs');
   const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=900;
   canvas.style.cssText='display:block;width:1280px;height:900px';
   document.body.replaceChildren(canvas);document.body.style.margin=0;
   const {stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:1280,height:900,background:false});
   stage.warmup();
   // Prewarm all tree variant bark/snow textures so subsequent draws do zero graph mutations.
   const renderOne=(drawFn)=>{
    stage.beginFrame(1280,900,1);
    stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
    drawFn();
    stage.finishFrame();
    return extractRGBA(1280,900);
   };
   const probes=[];
   for(const upper of [false,true])for(let variant=0;variant<4;variant++){
    const p=renderOne(()=>{
     const view=stage.treePairPool.acquire();
     stage.renderLivingSide(upper?view.upper:view.lower,undefined,{x:300,y:upper?600:100,upper,variant,length:800});
    });
    const at=(x,y,k=3)=>p[(Math.round(y)*1280+Math.round(x))*4+k];
    const extensionStart=upper?10:400,extensionEnd=upper?300:880;
    const colors=new Set();
    for(let y=extensionStart;y<extensionEnd;y+=7){
     if(at(300,y)<240)throw Error('Gap in bark '+upper+'/'+variant+'/'+y);
     if(at(300-TREE_WIDTH/2-5,y)>0||at(300+TREE_WIDTH/2+5,y)>0)throw Error('Extension escapes collision core');
     colors.add([at(300,y,0),at(300,y,1),at(300,y,2)].join(','));
    }
    if(colors.size<12)throw Error('Bark detail collapsed into a stretched scanline');
    probes.push({upper,variant,colors:colors.size});
   }
   for(const upper of [false,true])for(const kind of ['rot','hollow','moss','vine']){
    const p=renderOne(()=>{
     const view=stage.treePairPool.acquire();
     stage.renderVariantSide(upper?view.upper:view.lower,undefined,{x:300,y:upper?600:100,upper,kind,snow:1,rain:1,visibleReach:800});
    });
    const py=upper?20:850;
    const alpha=p[(py*1280+300)*4+3];
    if(alpha<240)throw Error('Variant bark gap '+kind+'/'+upper+' alpha='+alpha);
   }
   // Warm up all scene tree configurations first so steady frames perform zero child-list mutations.
   const draw=(snow,age)=>{
    stage.beginFrame(1280,900,1);
    stage.skySprite.visible=true;stage.skySprite.texture=Texture.WHITE;stage.skySprite.tint='#e9eddf';
    stage.skySprite.position.set(0,0);stage.skySprite.setSize(1280,900);
    stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
    for(let i=0;i<6;i++){
     const x=105+i*210;
     const view=stage.treePairPool.acquire();
     if(i<4){
      stage.renderLivingSide(view.upper,undefined,{x,y:310,upper:true,variant:i,length:900,snow,rain:.6});
      stage.renderLivingSide(view.lower,undefined,{x,y:440,upper:false,variant:i,length:900,snow,rain:.6});
     }else{
      stage.renderVariantSide(view.upper,undefined,{x,y:310,upper:true,kind:i===4?'rot':'hollow',breakAge:age,snow,rain:.6,visibleReach:900});
      stage.renderVariantSide(view.lower,undefined,{x,y:440,upper:false,kind:i===4?'rot':'hollow',breakAge:age,snow,rain:.6,visibleReach:900});
     }
    }
    stage.finishFrame();
   };
   window.drawTrees=draw;
   draw(.5,undefined);const first=extractRGBA(1280,900);
   draw(.5,undefined);const second=extractRGBA(1280,900);
   const lateEdits=stage.lastFrameChildEdits;
   if(lateEdits)throw Error('Tree scene rebuilt child list after warmup: '+lateEdits);
   if(!first.every((v,i)=>v===second[i]))throw Error('Paused trees change between renders');
   return {probes,lateEdits};
  });
  }catch(e){console.error('MODULAR TREES EVAL CONTEXT',{name,errors,failed});throw e;}
  await fs.mkdir('test-results/modular-trees',{recursive:true});
  for(const [label,snow,age] of [['bare',0,null],['winter',1,null],['breaking',.5,.12]]){
   const preview=await page.evaluate(({snow,age})=>{
    drawTrees(snow,age===null?undefined:age);
    return document.querySelector('canvas').toDataURL('image/webp',.8).split(',')[1];
   },{snow,age});
   await page.evaluate(({snow,age})=>drawTrees(snow,age===null?undefined:age),{snow,age});
   await page.screenshot({path:'test-results/modular-trees/'+name+'-'+label+'.png'});
   if(name==='chromium'){
    console.log('TREE_PREVIEW_BEGIN '+label);
    for(let i=0;i<preview.length;i+=8000)console.log('TREE_PREVIEW_CHUNK '+preview.slice(i,i+8000));
    console.log('TREE_PREVIEW_END');
   }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS MODULAR TREES '+name+' '+JSON.stringify(result));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
