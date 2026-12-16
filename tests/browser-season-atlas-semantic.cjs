// A content-based seasonal parallax semantic regression: checks the shipped layered WebPs.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const OUT='test-results/season-atlas-semantic';
fs.mkdirSync(OUT,{recursive:true});

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  await page.goto(process.env.GAME_URL||'http://127.0.0.1:5501/',{waitUntil:'networkidle'});
  const data=await page.evaluate(async()=>{
   const [{loadAssets,images},{SEASON_IDS},{journeySeason},{setWeatherMode},{climateReferenceSeconds}]=await Promise.all([
    import('/js/assets.mjs'),import('/js/climate-timeline.mjs'),
    import('/js/seasons.mjs'),import('/js/weather.mjs'),
    import('/js/climate-progress.mjs')
   ]);
   await loadAssets();
   const warmScores=[],iceScores=[];
   for(const name of ['spring','summer','autumn','winter']){
    const far=images.get(`parallax-${name}-far`),mid=images.get(`parallax-${name}-mid`),floor=images.get(`parallax-${name}-floor`);
    if(!far||!mid||!floor)throw Error(`Missing parallax set for ${name}`);
    const c=document.createElement('canvas');c.width=1024;c.height=576;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(far,0,0,1024,576);
    ctx.drawImage(mid,0,576-384,1024,384);
    ctx.drawImage(floor,0,576-192,1024,192);
    const {data:rgba}=ctx.getImageData(0,0,1024,576);
    let warm=0,ice=0,samples=0;
    for(let y=220;y<570;y+=6)for(let x=0;x<1024;x+=6){
     const k=(y*1024+x)*4,r=rgba[k],g=rgba[k+1],b=rgba[k+2];
     if(r>g*1.12&&r>b*1.45&&r>90)warm++;
     if(b>=r+10&&b>=g&&b>170)ice++;
     samples++;
    }
    warmScores.push(warm/samples);
    iceScores.push(ice/samples);
   }
   setWeatherMode('auto');
   const ids=Object.fromEntries(['spring','summer','autumn','winter'].map(k=>[k,SEASON_IDS[k]]));
   return {warmScores,iceScores,ids,
    actualSeason:[0,.34,.56,.85].map(progress=>{
     const mode='aventura',seed=104,elapsed=climateReferenceSeconds(mode,seed)*progress;
     return journeySeason({mode,seed,elapsed,distance:28000,score:560}).to;
    })};
  });
  assert.deepEqual(data.ids,{spring:0,summer:1,autumn:2,winter:3});
  assert.deepEqual(data.actualSeason,[0,1,2,3]);
  const [springWarm,summerWarm,autumnWarm,winterWarm]=data.warmScores;
  const [,summerIce,,winterIce]=data.iceScores;
  assert.ok(autumnWarm>summerWarm*2.0&&autumnWarm>springWarm*1.5&&autumnWarm>winterWarm*4.0,
   'Autumn parallax must clearly lead warm terracotta/amber foliage: '+JSON.stringify(data.warmScores));
  assert.ok(winterIce>summerIce*2.0,'Winter parallax must lead cool frost tones: '+JSON.stringify(data.iceScores));
  fs.writeFileSync(path.join(OUT,'actual-webp-semantic.json'),JSON.stringify(data,null,2));
  console.log('ATLAS_VISUAL_SEMANTIC '+JSON.stringify(data));
  await page.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
