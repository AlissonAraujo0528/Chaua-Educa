// Dedicated real-art previews for the original four-cell clay-breath sheet.
// Used by the V3 final QA: do not synthesize substitute heads or silhouettes.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const out='test-results/climate-breath-v3';
fs.mkdirSync(out,{recursive:true});

(async()=>{
 const browser=await launchChromium();
 try{
  for(const viewport of [{width:1366,height:638},{width:390,height:844}]){
   const page=await browser.newPage({viewport,deviceScaleFactor:1});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await installWebglHarness(page);
   await page.route(/\/js\/script\.js(?:\?.*)?$/,route=>route.fulfill({body:'',contentType:'text/javascript'}));
   await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
   const results=await page.evaluate(async()=>{
    const [{images},{winterBreathSettings},{Texture}]=await Promise.all([
     import('/js/assets.mjs'),import('/js/winter-vfx.mjs'),import('/js/vendor/pixi/pixi-8.6.6.mjs')
    ]);
    const canvas=document.createElement('canvas');
    canvas.width=960;canvas.height=580;
    canvas.style.cssText='position:fixed;inset:0;width:960px;height:580px;background:#294a54';
    document.body.replaceChildren(canvas);
    const {stage,dispose}=await window.createTestWebglRenderer(canvas,{width:960,height:580,background:false});
    const breath=images.get('clay-breath');
    if(!breath||breath.naturalWidth!==512||breath.naturalHeight!==128)
      throw Error('Original breath atlas dimensions changed');
    const breathSource=stage.textures.entry(breath).source;
    const chooseTime=(kind)=>{
     let chosen=0,closest=Infinity;
     for(let i=0;i<1800;i++){
      const t=i/100,settings=winterBreathSettings(kind,1,t);
      if(!settings)continue;
      const phase=((settings.time/settings.period)%1+1)%1;
      const delta=Math.abs(phase-settings.duration*.5);
      if(delta<closest){closest=delta;chosen=t;}
     }
     return chosen;
    };
    const draw=(kind,time,snow,cold=snow)=>{
     stage.beginFrame(960,580,1);
     stage.skySprite.visible=true;stage.skySprite.texture=Texture.WHITE;stage.skySprite.tint='#294a54';
     stage.skySprite.position.set(0,0);stage.skySprite.setSize(960,580);
     stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
     stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
     if(kind==='chaua')
      stage.drawBirdLayer({x:450,y:275,scale:1.9,time,wing:.30,snow,cold,vy:0,flapImpulse:0},stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false);
     if(kind==='snake')
      stage.drawSnake(stage.snakePool.acquire(),{id:0,kind:'wood',x:390,top:120,bottom:410,
       snake:{kind:'snake',phase:'watching',age:2}},false,snow,time,false,cold,stage.animalWeather);
     if(kind==='hawk')
      stage.drawHawk(stage.hawkPool.acquire()._slot,{id:0,kind:'hawk',x:440,y:275,phase:'crossing',warning:0,
       dive:false,retreat:false},time,false,snow,0,false,cold,stage.animalWeather);
     stage.finishFrame();
     const usedBreath=stage.breathLayer.count>0&&stage.breathLayer.pool[0].texture.source===breathSource;
     return {puffs:usedBreath?stage.breathLayer.count:0,dataUrl:canvas.toDataURL('image/png')};
    };
    const rows=[];
    try{
     for(const kind of ['chaua','snake','hawk']){
      const time=chooseTime(kind);
      const coldRun=draw(kind,time,1);
      const dryRun=draw(kind,time,0);
      const beforeRun=draw(kind,time,0,1);
      rows.push({kind,time,cold:coldRun.puffs,dry:dryRun.puffs,beforeDeposition:beforeRun.puffs,frameCold:coldRun.dataUrl,frameDry:dryRun.dataUrl});
     }
    }finally{dispose();}
    return rows;
   });
   for(const row of results){
    assert.ok(row.cold>=1 && row.cold<=6,
     row.kind+' did not use existing breath animation in winter');
    assert.equal(row.dry,0,row.kind+' shows breath outside winter');
    assert.ok(row.beforeDeposition>=1&&row.beforeDeposition<=6,row.kind+' loses cold breath before snow deposition');
    for(const state of ['frameCold','frameDry']){
     const image=Buffer.from(row[state].split(',')[1],'base64');
     const file=path.join(out,viewport.width+'-'+row.kind+
      '-'+(state==='frameCold'?'winter':'dry')+'.png');
     fs.writeFileSync(file,image);
    }
    console.log('WINTER_BREATH_REAL_ART '+JSON.stringify({
     viewport,kind:row.kind,time:row.time,winterBreathPuffs:row.cold,
     dryBreathPuffs:row.dry
    }));
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
