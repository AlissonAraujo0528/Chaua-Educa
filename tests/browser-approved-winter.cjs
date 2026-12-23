const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:800}});
  await page.goto((process.env.GAME_URL||'http://127.0.0.1:5501/')+'?clima=winter&perf-test=1&perf-ab=direct-snow',{waitUntil:'networkidle'});
  const results=await page.evaluate(async()=>{
   const {images,loadAssets,loadCatalogAsset}=await import('/js/assets.mjs');await loadAssets();
   const pixels=async key=>{
    const img=images.get(key)||await loadCatalogAsset(key);
    const canvas=document.createElement('canvas');
    canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(img,0,0);
    return {w:canvas.width,h:canvas.height,data:c.getImageData(0,0,canvas.width,canvas.height).data};
   };
   const output=[];
   for(const kind of ['lower','upper']){
    const [base,overlay,snow]=await Promise.all([pixels(`trees-${kind}`),pixels(`trees-${kind}-overlay-04`),pixels(`trees-${kind}-snow-04`)]);
    let same=0,changed=0,ceiling=0,icicle=0,diffSum=0;
    for(let i=0;i<base.data.length;i+=4){
     const y=Math.floor((i/4)/base.w)%512;
     if(overlay.data[i+3]===0 && base.data[i+3]>0){
      if(Math.abs(base.data[i+3]-snow.data[i+3])>1)
       throw new Error(`${kind}: original wood alpha changed at pixel ${i/4}`);
      const d=Math.max(Math.abs(base.data[i]-snow.data[i]),Math.abs(base.data[i+1]-snow.data[i+1]),Math.abs(base.data[i+2]-snow.data[i+2]));
      if(base.data[i+3]===255&&d>80)
       throw new Error(`${kind}: solid wood changed at pixel ${i/4} (${d})`);
      diffSum+=(Math.abs(base.data[i]-snow.data[i])+Math.abs(base.data[i+1]-snow.data[i+1])+Math.abs(base.data[i+2]-snow.data[i+2]))/3;
      same++;
     }
     if(overlay.data[i+3]>30)changed++;
     if(kind==='upper'&&y<55&&overlay.data[i+3]>5)ceiling++;
     if(kind==='upper'&&y>480&&overlay.data[i+3]>30)icicle++;
    }
    if(same&&diffSum/same>4)throw new Error(`${kind}: wood mean diff ${diffSum/same} too high`);
    output.push({kind,same,changed,ceiling,icicle});
   }
   const {RUNTIME_ART}=await import('/js/runtime-art-data.mjs');
   const [springFar,winterFar]=await Promise.all([pixels('parallax-spring-far'),pixels('parallax-winter-far')]);
   return {output,background:[springFar.w,springFar.h,winterFar.w,winterFar.h],
    shedding:[0,1,2,3,4,5].every(i=>Object.keys(RUNTIME_ART.fx.frames).some(k=>k.startsWith(`snow-${i}-`)))};
  });
  assert.deepEqual(results.background,[1024,576,1024,576]);
  assert.equal(results.shedding,true);
  for(const r of results.output){
   assert.ok(r.same>30_000&&r.changed>2_000,JSON.stringify(r));
   if(r.kind==='upper'){assert.equal(r.ceiling,0);assert.ok(r.icicle>50);}
  }
  console.log('PASS NEW WINTER ART transparent snow, unchanged original wood, ice tips, weather atlas, shedding',results);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
