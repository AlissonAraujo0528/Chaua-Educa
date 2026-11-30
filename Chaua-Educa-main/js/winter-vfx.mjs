import {PERF_AB_VARIANT} from './perf-ab.mjs';

// Winter VFX are procedural and compute Pixi particle emissions without 2D canvas caches.
const clamp01=v=>Math.min(1,Math.max(0,Number.isFinite(v)?v:0));
const wrap=(v,span)=>((v%span)+span)%span;

// Far and mid-distance snow are drawn beneath the animals. Near-camera flakes
// are sparse and do not compete with fruits, HUD, predators or HUD controls.
const FOREGROUND_LAYERS_NORMAL = Object.freeze([{depth: 1, count: 11}]);
const FOREGROUND_LAYERS_LOW = Object.freeze([{depth: 1, count: 4}]);
const BACKGROUND_LAYERS_NORMAL = Object.freeze([{depth: .32, count: 36}, {depth: .68, count: 41}]);
const BACKGROUND_LAYERS_LOW = Object.freeze([{depth: .32, count: 12}, {depth: .68, count: 12}]);

export function drawSnowfall(c,w,h,time,intensity,reduced=false,low=false,wind=0,foreground=false,motion=null){
 const amount=clamp01(intensity);
 if(amount<=.012||reduced||w<=0||h<=0||PERF_AB_VARIANT==='snow-flakes-off')return;
 if(c?.isPixiSink!==true||typeof c.emitSnowFlake!=='function')return;
 const layers=foreground?(low?FOREGROUND_LAYERS_LOW:FOREGROUND_LAYERS_NORMAL):
  (low?BACKGROUND_LAYERS_LOW:BACKGROUND_LAYERS_NORMAL);
 for(const {depth,count} of layers){
  const alpha=Math.min(.96,amount*(foreground?.90:.70+depth*.25));
  for(let i=0;i<count;i++){
   const seed=(i+1)*137.71+depth*191.43;
   const velocity=13+depth*28+(i%5)*3;
   const y=wrap(seed*17.31+time*velocity,h+60)-30;
   const sway=Math.sin(time*(.54+depth*.42)+seed)*((1-depth)*12+4);
   const x=wrap(seed*29.17-(motion?.wind??time*wind)*21-time*depth*4+sway,w+60)-30;
   const size=(foreground?12:3.5+depth*7)+(i%4)*.85;
   const rotation=seed+time*((i%2===0?1:-1)*(.22+depth*.15));
   c.emitSnowFlake((i+(foreground?1:0))%3,x,y,size,alpha,foreground,rotation);
  }
 }
}

// Grow coverage instead of fading the whole snow sheet through translucent white.
// Stable column delays give an uneven edge; every column grows downward and
// reaches the exact authored extent at full cover. No RNG or pixel readback.
export function snowRevealHeight(intensity,column=0){
 const amount=clamp01(intensity);
 const progress=1-Math.pow(1-amount,1.6);
 const delay=((Math.imul(column+1,73)>>>0)%101)/101*.18;
 return clamp01((progress-delay)/(1-delay));
}
// Cache clipping geometry for visually identical snow-masks. The old path
// allocation was repeated once PER visible trunk and frame.
// Visible contact crystals supplement the authored snow without covering the
// flight corridor. Low detail keeps the same contrast with fewer particles.
export function drawSnowContact(c,x,y,intensity,time,seed=0,reduced=false,low=false,falling=false,wind=0,gust=0){
 const snow=clamp01(intensity);
 if(snow<=.15||reduced)return;
 if(c?.isPixiSink!==true||typeof c.emitSnowFlake!=='function')return;
 const count=low?1:2;
 const alpha=Math.min(.92,.55+(snow-.15)*.44);
 for(let i=0;i<count;i++){
  const phase=wrap(time*.23+seed*.17+i*.31,1);
  if(!falling&&wind<.25&&Math.abs(gust)<.18)continue;
  // Loose powder separates from the cap and accelerates down as air carries it.
  const age=wrap(time*.75+seed*.17+i*.37,1);
  const sx=x+(i-(count-1)/2)*14+(-wind*20+Math.sin(phase*Math.PI*2)*4)*age;
  const sy=y+age*age*22+gust*age*7;
  const r=(1.0+(i%2)*.35)*(.7+snow*.3);
  c.emitSnowFlake(2,sx,sy,r*3.2,alpha*(1-age*.65),'contact',age);
 }
}

export function winterOverlayStages(intensity){
 const level=clamp01(intensity)*4;
 const base=Math.floor(level);
 const fraction=level-base;
 if(base>=4)return [{stage:4,alpha:1}];
 if(base===0)return fraction>.001?[{stage:1,alpha:fraction}]:[];
 return fraction>.001?[{stage:base,alpha:1-fraction},{stage:base+1,alpha:fraction}]:
  [{stage:base,alpha:1}];
}


// Cold breath never replaces an existing animal sprite: this function only
// schedules the original four-frame clay-breath.webp VFX, independently for
// each animal, according to the same winter weight as the scenery.
const BREATH_PROFILES=Object.freeze({
 chaua:Object.freeze({period:2.85,duration:.34,speedX:18,liftY:-9,offset:0,sizeMultiplier:.90}),
 snake:Object.freeze({period:3.65,duration:.28,speedX:13,liftY:-8,offset:.83,sizeMultiplier:.74}),
 hawk:Object.freeze({period:4.15,duration:.23,speedX:21,liftY:-7,offset:1.71,sizeMultiplier:.72})
});
export function winterBreathSettings(kind,snow,time,{reduced=false,low=false,activity=0,seed=0}={}){
 const cfg=BREATH_PROFILES[kind],cold=clamp01(snow),motion=clamp01(activity);
 if(!cfg||!Number.isFinite(time)||cold<=.18||reduced||motion>.88)return null;
 // Sparse VFX in low detail; in high detail use two staggered original
 // atlas puffs. Fast movement makes vapor less intense, not more opaque.
 const period=cfg.period*(low?1.22:1);
 const shifted=time+cfg.offset+(Number.isFinite(seed)?seed*.017:0);
 const phase=wrap(shifted/period,1);
 if(phase>=cfg.duration)return null;
 const strength=Math.min(.68,(cold-.18)/.82*.56)*(1-motion*.68)*(low?.75:1);
 if(strength<=.015)return null;
 return {strength,time:shifted,period,duration:cfg.duration,
  speedX:cfg.speedX,liftY:cfg.liftY,puffs:low?1:2,sizeMultiplier:cfg.sizeMultiplier};
}
