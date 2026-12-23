// Verify native WebGL seasonal crossfades require zero Canvas 2D readbacks,
// zero OffscreenCanvas staging buffers, and zero steady scene-graph allocations.
const assert=require('node:assert/strict');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
(async()=>{
 const browser=await launchChromium();
 try{
  for(const noOffscreen of [false,true]){
   const page=await browser.newPage({viewport:{width:1440,height:960},deviceScaleFactor:2}),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   if(noOffscreen)await page.addInitScript(()=>{window.OffscreenCanvas=undefined;});
   await installWebglHarness(page);
   await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
   const gameURL=new URL(process.env.GAME_URL||'http://127.0.0.1:5501/');
   await page.goto(gameURL.href,{waitUntil:'networkidle'});
   const records=await page.evaluate(async noOffscreen=>{
    const {images}=await import('/js/assets.mjs');
    let readCalls=0;
    const origRead=CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData=function(...args){readCalls++;return origRead.apply(this,args);};
    const canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;inset:0;width:100vw;height:100vh';
    document.body.append(canvas);
    const {renderer:r,stage,gpu,extractRGBA,dispose}=await window.createTestWebglRenderer(canvas,{width:innerWidth*2,height:innerHeight*2,background:true});
    try{
     const forest=images.get('forest');
     if(!forest)throw Error('Missing forest after renderer.ready');
     // Warm up first seasonal draw before asserting zero late child edits.
     stage.beginFrame(r.w,r.h,r.dpr);
     stage.drawBackground(35,15000,2,false,false,.5);
     stage.finishFrame();
     const out=[];
     for(const [stageIdx,mix] of [[0,1],[1,.5],[2,.25],[2,.5],[2,1],[3,.75],[3,1]]){
      stage.beginFrame(r.w,r.h,r.dpr);
      stage.drawBackground(35,15000,stageIdx,false,false,mix);
      stage.finishFrame();
      const pixelAlpha=extractRGBA(1,1)[3];
      const [base,overlay]=stage.parallaxLayer.container.visible?[stage.parallaxLayer.farA,stage.parallaxLayer.farB]:stage.seasonalLayer.layers;
      out.push({
       stageIdx,mix,readCalls,
       childEdits:stage.lastFrameChildEdits,
       baseVisible:base.visible,
       overlayVisible:overlay.visible,
       pixelAlpha
      });
     }
     if(!noOffscreen){
      const {Game}=await import('/js/engine.mjs');
      const {loadCatalogAsset}=await import('/js/assets.mjs');
      const {winterStageKey}=await import('/js/precomposed-winter.mjs');
      const game=new Game();
      Object.assign(r.safeInsets,{top:31,right:49,bottom:17,left:55});
      const view=r.getViewport();
      r.game(game,false);
      if(stage.worldActorsInner.x!==view.x-view.worldLeft*view.scale||stage.worldActorsInner.scale.x!==view.scale)
       throw Error('Pixi ignored the flight safe area');

      const image=await loadCatalogAsset(winterStageKey(3));
      const gl=gpu.gl,upload=gl.texImage2D,subUpload=gl.texSubImage2D;
      let uploads=0;
      gl.texImage2D=function(...args){uploads++;return upload.apply(this,args);};
      gl.texSubImage2D=function(...args){uploads++;return subUpload.apply(this,args);};
      try{
       stage.streamSink.prepareImage(image,3);
       if(uploads<1)throw Error('Snow preparation did not upload the page');
      }finally{
       gl.texImage2D=upload;gl.texSubImage2D=subUpload;
       stage.streamSink.releaseImage(image);image.close?.();
      }

      const rain=step=>{
       stage.bgRainLayer.begin();
       stage.rainSink.emitRainDrop(step,0,0,35,35,1,false);
       stage.bgRainLayer.end();
       const {container,pool}=stage.bgRainLayer;
       if(container.texture.source!==pool[0].texture.source)throw Error('Rain retained an obsolete atlas');
      };
      rain(0);rain(4);
      stage.onContextRestored();rain(0);
      const sourceCount=stage.textures.sources.size;
      for(let recovery=0;recovery<3;recovery++){
       stage.onContextRestored();rain(0);
       if(stage.textures.sources.size!==sourceCount)throw Error('Recovery retained old texture entries');
      }
     }
     return out;
    }finally{CanvasRenderingContext2D.prototype.getImageData=origRead;dispose();}
   },noOffscreen);
   assert.deepEqual(errors,[]);
   assert.ok(records.every(x=>x.readCalls===0),'WebGL transition triggered 2D readback');
   assert.ok(records.every(x=>x.childEdits===0),'WebGL transition mutated scene graph children');
   assert.ok(records.every(x=>x.pixelAlpha===255),'WebGL transition rendered transparent pixels');
   await page.close();
   console.log('PASS WebGL zero-readback seasonal transitions',noOffscreen?'no-offscreen':'default',records.length);
  }
  const page=await browser.newPage({viewport:{width:834,height:375}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{window.createImageBitmap=undefined;});
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/');
  await page.locator('#start-training:not([disabled])').click();
  const state=value=>page.waitForFunction(value=>document.querySelector('#app').dataset.state===value,value);
  await state('playing');
  await page.evaluate(()=>{
   const canvas=document.querySelector('#forest');
   const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
   const extension=gl.getExtension('WEBGL_lose_context');
   window.restoreTestContext=()=>extension.restoreContext();
   extension.loseContext();
  });
  await state('paused');
  assert.equal(await page.locator('#resume-button').isDisabled(),true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#app').getAttribute('data-state'),'paused');
  await page.evaluate(()=>window.restoreTestContext());
  await page.locator('#resume-button:not([disabled])').waitFor();
  assert.equal(await page.locator('#app').getAttribute('data-state'),'paused');
  await page.locator('#resume-button').click();
  await state('playing');
  assert.deepEqual(errors,[]);
  console.log('PASS WebGL recovery and glyph fallback without ImageBitmap');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
