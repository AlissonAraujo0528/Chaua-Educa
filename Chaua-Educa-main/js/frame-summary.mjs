// Shared RAF interval statistics. No browser APIs or instrumentation.
const round=(x,n=2)=>Number(x.toFixed(n));
export function summarizeFrames(samples){
 const buf=new Float64Array(samples.length);
 let count=0,total=0,over22=0,over33=0,over50=0,over100=0;
 for(let i=0;i<samples.length;i++){
  const raw=samples[i];
  const ms=typeof raw==='number'?raw:raw.dt;
  if(ms>0&&Number.isFinite(ms)){
   buf[count++]=ms;
   total+=ms;
   if(ms>22)over22++;if(ms>33.33)over33++;if(ms>50)over50++;if(ms>100)over100++;
  }
 }
 if(!count)return {frames:0,fps:null,onePercentLowFps:null,frameP50Ms:null,frameP95Ms:null,frameP99Ms:null,maxFrameMs:null,framesOver22Ms:0,framesOver33Ms:0,framesOver50Ms:0,framesOver100Ms:0};
 const dt=count===buf.length?buf:buf.subarray(0,count);
 dt.sort();
 const pick=p=>round(dt[Math.floor((count-1)*p)],1);
 const worstCount=Math.max(1,Math.ceil(count*.01));
 let worstMs=0;for(let i=count-worstCount;i<count;i++)worstMs+=dt[i];
 return {
  frames:count,
  fps:round(count*1000/total),
  // 1% low: inverse mean frametime of the slowest 1% of complete frames.
  onePercentLowFps:round(1000*worstCount/worstMs),
  frameP50Ms:pick(.5),frameP95Ms:pick(.95),frameP99Ms:pick(.99),
  maxFrameMs:round(dt[count-1],1),
  framesOver22Ms:over22,framesOver33Ms:over33,
  framesOver50Ms:over50,framesOver100Ms:over100
 };
}


// Half a refresh interval separates ordinary jitter from a missed refresh.
export function frameBudget(targetHz) {
 if(targetHz!==60&&targetHz!==120)throw new RangeError('Expected a 60 or 120 Hz target');
 const frameMs=1000/targetHz;
 return {targetHz,frameMs,slowFrameThresholdMs:frameMs*1.5};
}

export function summarizeFrameBudget(samples,budget) {
 let over=0,total=0;
 for(const {dt} of samples){
  if(!Number.isFinite(dt)||dt<=0)continue;
  total++;
  if(dt>budget.slowFrameThresholdMs)over++;
 }
 return {framesOutsideBudget:over,percentOutsideBudget:total?round(100*over/total):null};
}
