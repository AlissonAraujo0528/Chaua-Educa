const assert=require('node:assert/strict');
const {launchChromium,installWebglHarness}=require('./helpers/pixi-webgl.cjs');
const components=function(rgba,width,height,selected){
 const seen=new Uint8Array(width*height),queue=new Int32Array(width*height),parts=[];
 for(let start=0;start<seen.length;start++)if(!seen[start]&&selected(rgba[start*4],rgba[start*4+1],rgba[start*4+2],rgba[start*4+3])){
  let read=0,write=0,minX=width,minY=height,maxX=0,maxY=0;seen[start]=1;queue[write++]=start;
  while(read<write){
   const at=queue[read++],x=at%width,y=(at-x)/width;
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   for(const n of [x>0?at-1:-1,x<width-1?at+1:-1,at-width,at+width,x>0?at-width-1:-1,x<width-1?at-width+1:-1,x>0?at+width-1:-1,x<width-1?at+width+1:-1])if(n>=0&&n<seen.length&&!seen[n]&&selected(rgba[n*4],rgba[n*4+1],rgba[n*4+2],rgba[n*4+3])){seen[n]=1;queue[write++]=n;}
  }
  parts.push({area:write,x:minX,y:minY,w:maxX-minX+1,h:maxY-minY+1});
 }
 return parts.sort((a,b)=>b.area-a.area);
};
(async()=>{
 const browser=await launchChromium();
 try{
  const page=await browser.newPage({viewport:{width:512,height:512}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await installWebglHarness(page);
  await page.route(/\/js\/script\.js(?:\?.*)?$/,r=>r.fulfill({contentType:'text/javascript',body:''}));
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;inset:0;width:512px;height:512px';document.body.replaceChildren(canvas);
   const {stage,extractRGBA}=await window.createTestWebglRenderer(canvas,{width:512,height:512,background:false});
   window.visualTest={stage,extractRGBA};
  });
  await page.evaluate(source=>{window.pixelComponents=Function('return ('+source+')')();},components.toString());
  const atlasChecks=await page.evaluate(async()=>{
   const {SPRITES}=await import('/js/sprite-data.mjs'),{images}=await import('/js/assets.mjs');
   const result=[];const cell=document.createElement('canvas');cell.width=384;cell.height=384;const c=cell.getContext('2d',{willReadFrequently:true});
   for(const [name,data]of Object.entries(SPRITES).filter(([name])=>name!=='snake'))for(let i=0;i<16;i++){
    c.clearRect(0,0,384,384);c.drawImage(images.get(`${name}-atlas`),...data.frames[i].rect,0,0,384,384);
    const p=c.getImageData(0,0,384,384).data;let gutter=0;
    for(let y=0;y<384;y++)for(let x=0;x<384;x++)if(x<10||y<10||x>=374||y>=374)gutter=Math.max(gutter,p[(y*384+x)*4+3]);
    const parts=window.pixelComponents(p,384,384,(r,g,b,a)=>a>100),total=parts.reduce((n,p)=>n+p.area,0);
    result.push({name,i,gutter,body:parts[0]?.area||0,connected:(parts[0]?.area||0)/total});
   }
   return result;
  });
  for(const f of atlasChecks){assert.equal(f.gutter,0,`${f.name} ${f.i}: clipped gutter`);assert.ok(f.body>300&&f.connected>.97,`${f.name} ${f.i}: missing or fragmented body`);}
  console.log('PASS 32 active bird/hawk atlas cells: transparent gutters, complete principal silhouettes');
  const blinkChecks=await page.evaluate(async()=>{
   const {SPRITES}=await import('/js/sprite-data.mjs');
   const canvas=document.createElement('canvas');canvas.width=800;canvas.height=700;
   const {stage,extractRGBA,dispose}=await window.createTestWebglRenderer(canvas,{width:800,height:700,background:false});
   const results=[];
   try{
    for(const scale of [.36,.74,2.145,4.16]){
     const factor=27.7027*scale/SPRITES.chaua.landmarkWidth,eye=SPRITES.chaua.frames[12].eye;
     const ex=400+(eye[0]-192)*factor,ey=250+(eye[1]-192)*factor;
     const draw=time=>{
      stage.beginFrame(800,700,1);
      stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
      stage.drawBirdLayer({x:400,y:250,scale,perched:true,time},stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false);
      stage.finishFrame();
      return extractRGBA(800,700);
     };
     const initial=draw(0);let eyeChanges=0;
     for(const time of [3.6,3.66,3.775,3.86,3.99,4]){
      const pixels=draw(time);let outside=0;
      for(let y=0;y<700;y++)for(let x=0;x<800;x++){
       const k=(y*800+x)*4,changed=initial[k]!==pixels[k]||initial[k+1]!==pixels[k+1]||initial[k+2]!==pixels[k+2]||initial[k+3]!==pixels[k+3];
       if(!changed)continue;
       if(Math.abs(x-ex)>21*factor+2||Math.abs(y-ey)>25*factor+2)outside++;else eyeChanges++;
      }
      results.push({scale,time,outside});
     }
     results.push({scale,eyeChanges});
    }
   }finally{dispose();}
   return results;
  });
  for(const r of blinkChecks){if('outside'in r)assert.equal(r.outside,0,`blink moves body/feet at scale ${r.scale}, time ${r.time}`);else assert.ok(r.eyeChanges>0,`blink missing at scale ${r.scale}`);}
  console.log('PASS perched blink at four scales: only the eye changes, body and feet stay registered');
  const snakeChecks=await page.evaluate(async()=>{
   const {stage}=window.visualTest;
   const {snakeA2Pose,snakeA2CollisionRects}=await import('/js/snake-a2.mjs');
   const output=[];
   for(const branch of [false,true])for(const phase of ['watching','warning','windup','striking','recovering','spent','leaving']){
    const wood={id:13,kind:'wood',x:220,bottom:320,variant:branch?'branch':'plain',
       snake:{phase,age:1,warningAge:.4,phaseAge:.1,retreat:false}};
    stage.beginFrame(512,512,1);
    stage.worldTreesContainer.visible=true;stage.worldTreesInner.position.set(0,0);stage.worldTreesInner.scale.set(1,1);
    stage.drawSnake(stage.snakePool.acquire(),wood,true,0,1,false,0,stage.animalWeather);
    stage.finishFrame();
    const sp=stage.snakePool.items[0];
    const pose=snakeA2Pose(wood.snake,true),normalPose=snakeA2Pose(wood.snake),hitboxes=snakeA2CollisionRects(wood,true);
    output.push({
     branch,phase,
     count:stage.snakePool.count,
     src:sp?.texture?.source?.resource?.src||'',
     frameW:sp?.texture?.frame?.width||0,
     pose,normalPose,hitboxes:hitboxes.length
    });
   }
   return output;
  });
  for(const r of snakeChecks){
   assert.equal(r.count,1,'A2 snake must be drawn as one sprite without a second head');
   assert.ok(r.src.split(/[?#]/)[0].endsWith(r.pose.key==='idle'?'/public/snake/base/idle.webp':'/public/snake/attack/attack.webp'));
   assert.equal(r.frameW,384);
   assert.ok(r.hitboxes>10,'A2 collision mask missing');
   assert.deepEqual(r.pose,r.normalPose,'Reduced motion retains the same collision pose');
  }
  console.log('PASS reduced-motion A2 snake draws one official WebGL sprite and keeps its pixel mask');
  const beaks=[];
  for(let i=0;i<60;i++){
   const beak=await page.evaluate(i=>{
    const {stage,extractRGBA}=window.visualTest;
    const cases=[{}, {vy:360},{turbo:true},{reaction:.13},{stamina:.1},{defeated:true,impactProgress:0}];
    stage.beginFrame(512,512,1);
    stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
    stage.drawBirdLayer({x:256,y:256,scale:.74,wing:(i%10)/9,time:2.5,...cases[Math.floor(i/10)%cases.length]},stage.birdPair,stage.birdHolder,stage.birdBlinkHolder,stage.birdBlinkEye,stage.birdBlinkMask,stage.birdFxGfx,stage.birdReactionSp1,stage.birdReactionSp2,stage.birdReactionNote,0,false);
    stage.finishFrame();
    return window.pixelComponents(extractRGBA(512,512),512,512,(r,g,b,a)=>a>180&&r>180&&g>65&&g<200&&b<85).find(p=>p.x>270);
   },i);
   assert.ok(beak,'beak landmark missing');beaks.push(beak);
  }
  // A tight invariant is meaningful within the SAME flight action, not across
  // deliberately different full-body sprites (fatal impact vs airborne) or FX.
  const flight=beaks.slice(0,10);
  for(const key of ['w','h','x','y']){
   const variation=Math.max(...flight.map(b=>b[key]))-Math.min(...flight.map(b=>b[key]));
   const tolerance={w:5,h:7,x:5,y:6}[key];
   assert.ok(variation<=tolerance,`ordinary flight beak jumps in ${key} (${variation}px): ${JSON.stringify(flight)}`);
  }
  const reference={x:flight.reduce((n,b)=>n+b.x,0)/flight.length,
   y:flight.reduce((n,b)=>n+b.y,0)/flight.length};
  beaks.forEach((b,i)=>{
   assert.ok(b.area>=12&&b.w>=4&&b.h>=4&&b.w<=50&&b.h<=50,
    `missing/detached primary beak in animation state ${i}: ${JSON.stringify(b)}`);
   assert.ok(Math.abs(b.x-reference.x)<=30&&Math.abs(b.y-reference.y)<=30,
    `duplicate or displaced beak at state ${i}: ${JSON.stringify({b,reference})}`);
  });
  console.log('PASS 60 bird frames: stable flight beak, one bounded beak in collision, turbo, pickups and impact');
  for(let i=0;i<144;i++){
   const pieces=await page.evaluate(i=>{
    const {stage,extractRGBA}=window.visualTest;
    stage.beginFrame(512,512,1);
    stage.worldActorsContainer.visible=true;stage.worldActorsInner.position.set(0,0);stage.worldActorsInner.scale.set(1,1);
    stage.drawHawk(stage.hawkPool.acquire()._slot,{id:3,x:256,y:256,warning:0,dive:i>=72,startX:400,startY:256,targetX:100,targetY:i>=72?400:256},.01+(i%72)/60,false,0,0,false,0,stage.animalWeather);
    stage.finishFrame();
    return window.pixelComponents(extractRGBA(512,512),512,512,(r,g,b,a)=>a>100&&!(r>245&&g>245&&b>245&&a<140)).filter(p=>p.area>=3);
   },i);
   assert.equal(pieces.length,1,`detached predator fragments at frame ${i}: ${JSON.stringify(pieces)}`);
  }
  console.log('PASS 144 predator frames (crossing and dive): no detached visible fragments');
  assert.deepEqual(errors,[]);console.log('PASS no JavaScript errors during WebGL visual regression');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
