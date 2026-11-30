const assert=require('node:assert/strict');
const fs=require('node:fs');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
(async()=>{
 const browser=await launchChromium();
 try {
  fs.mkdirSync('test-results/weather-trees',{recursive:true});
  for(const [width,height] of [[1366,638],[390,844]]){
   const page=await browser.newPage({viewport:{width,height}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await installWebglHarness(page);
   await page.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({contentType:'text/javascript',body:''}));
   await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
   await page.evaluate(async()=>{
    const {Game}=await import('/js/engine.mjs');
    const canvas=document.createElement('canvas');
    canvas.style.cssText='width:100vw;height:100vh;position:fixed;inset:0';
    document.body.replaceChildren(canvas);
    const {renderer,stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:innerWidth,height:innerHeight,background:true});
    window.renderer=renderer;window.__stage=stage;window.__extractRGBA=extractRGBA;
    window.game=new Game();game.state='playing';game.y=320;game.stageAge=5;
    const {hawkShapes,playerShapes,shapesIntersect}=await import('/js/collision.mjs');
    const {hawkUsesActionArt}=await import('/js/hawk-geometry.mjs');
    const h={x:400,y:300,phase:'crossing',dive:false};
    if(!hawkUsesActionArt(h))throw Error('authored predator not loaded');
    if(!shapesIntersect(playerShapes(315,316),hawkShapes(h)))throw Error('enlarged predator head has no collision');
    if(shapesIntersect(playerShapes(480,210),hawkShapes(h)))throw Error('empty predator corner collides');
    for(let dx=-160;dx<=160;dx+=10)for(let dy=-130;dy<=130;dy+=10){
     const e={...h,x:220+dx,y:320+dy};
     if(shapesIntersect(playerShapes(220,320),hawkShapes(e))&&!(Math.abs(dx)<140&&Math.abs(dy)<110))throw Error('action predator broad phase skips body contact');
    }
   });
   for(const [name,distance] of [['dawn',0],['summer',8000],['storm',11000],['transition',14900],['wind',16500],['clear',22000]]){
    const info=await page.evaluate(({distance})=>{
     game.distance=distance;game.stage=Math.min(3,Math.floor(distance/7000));game.sceneTime=42;
     game.entities=[
      {kind:'wood',id:11,x:390,top:130,bottom:500,variant:'plain',fragileSide:'top',fragileKind:'rot',decorSide:'bottom',decorKind:'moss'},
      {kind:'wood',id:12,x:670,top:130,bottom:500,variant:'plain',fragileSide:'bottom',fragileKind:'hollow',decorSide:'top',decorKind:'vine'}
     ];
     renderer.game(game,false);
     // At the trunk center, bark must continue above the flight corridor.
     const view=renderer.getViewport();
     const x=view.x+(419-view.worldLeft)*view.scale;
     const ratio=renderer.canvas.width/innerWidth;
     const sample=()=>{
      const d=window.__extractRGBA(renderer.canvas.width,renderer.canvas.height);
      const sx=Math.max(0,Math.min(renderer.canvas.width-1,Math.round(x*ratio)));
      const sy=Math.max(0,Math.min(renderer.canvas.height-1,Math.round((view.y-8)*ratio)));
      const o=(sy*renderer.canvas.width+sx)*4;
      return [d[o],d[o+1],d[o+2],d[o+3]];
     };
     const bark=sample();
     const trees=game.entities;game.entities=[];renderer.game(game,false);
     const background=sample();game.entities=trees;renderer.game(game,false);
     const continuous=x<0 || x>=innerWidth || view.y<9 || bark.some((v,i)=>Math.abs(v-background[i])>10);
     const frozen=window.__extractRGBA(renderer.canvas.width,renderer.canvas.height);
     renderer.game(game,false);
     const repeat=window.__extractRGBA(renderer.canvas.width,renderer.canvas.height);
     return {continuous,stable:frozen.every((v,i)=>v===repeat[i]),width:innerWidth,height:innerHeight};
    },{distance});
    assert.ok(info.stable,'paused rendering changes');
    assert.ok(info.continuous,'trunk is cut off above flight corridor');
    await page.screenshot({path:`test-results/weather-trees/${width}-${name}.png`});
   }
   for(const age of [0,.045,.085,.12,.2]) {
    await page.evaluate(async(age)=>{
     const stage=window.__stage;
     stage.beginFrame(renderer.w,renderer.h,renderer.dpr);
     stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
     const p=stage.treePairPool.acquire();
     stage.renderVariantSide(p.upper,undefined,{x:140,y:250,upper:true,kind:'rot',breakAge:age});
     stage.renderVariantSide(p.lower,undefined,{x:300,y:250,upper:false,kind:'hollow',breakAge:age});
     for(const side of [p.upper,p.lower]){
      if(age<.108){
       const expected=Math.floor(age/.108*3)*256;
       if(!side.crack.visible||side.crack.texture.frame.x!==expected||side.shardsGroup.visible)
        throw Error('Fracture skipped a frame or showed shards early');
      }else if(side.crack.visible||!side.shardsGroup.visible)throw Error('Fracture did not turn into shards');
     }

     stage.finishFrame();
    },age);
    await page.screenshot({path:`test-results/weather-trees/${width}-break-${age}.png`});
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
