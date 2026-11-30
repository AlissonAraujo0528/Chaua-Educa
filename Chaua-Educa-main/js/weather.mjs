import { JOURNEY,journeyReferenceDistance } from './journey.mjs';
import {lightningStrikeAt} from './lightning.mjs';
import { smoothstep } from './motion.mjs';
import {seasonFromFlight,seasonWeights} from './climate-timeline.mjs';

// All VISUAL weather in the active game reads the same seasonal clock.
// Numeric-distance inputs remain for existing world-physics wind and tests.
const visualWeightCache = new WeakMap();
const visualWeights=source=>{
    if (source && typeof source === 'object' && Number.isFinite(source.elapsed)) {
        let entry = visualWeightCache.get(source);
        if (entry && entry.elapsed === source.elapsed && entry.mode === source.mode && entry.tutorial === source.tutorial) {
            return entry.weights;
        }
        if (!entry) {
            entry = {elapsed: NaN, mode: undefined, tutorial: undefined, state: {from: 0, to: 0, mix: 1}, weights: [0, 0, 0, 0]};
            visualWeightCache.set(source, entry);
        }
        seasonWeights(seasonFromFlight(source, entry.state), entry.weights);
        entry.elapsed = source.elapsed;
        entry.mode = source.mode;
        entry.tutorial = source.tutorial;
        return entry.weights;
    }
    return seasonWeights(seasonFromFlight(source));
};

const rainStart = JOURNEY[1].start + 1500;
const rainEnd = JOURNEY[2].start - 1000;
const fadeDistance = 1400;

let weatherOverride = 'auto';

// Restore the saved user choice even if the URL contains unrelated query
// parameters such as ?perf-test=1. A valid explicit ?clima= override wins.
const VALID_WEATHER_MODES=new Set(['auto','spring','summer','autumn','winter','rain','storm']);
if(typeof localStorage!=='undefined'){
    try{
        const saved=localStorage.getItem('chaua-weather-mode')?.toLowerCase();
        if(VALID_WEATHER_MODES.has(saved))weatherOverride=saved;
    }catch{/* Storage may be blocked; default to auto. */}
}
if(typeof location!=='undefined' && location.search){
    const params=new URLSearchParams(location.search);
    const requested=(params.get('clima')||params.get('weather')||'').toLowerCase();
    if(VALID_WEATHER_MODES.has(requested))weatherOverride=requested;
}

export function getWeatherMode() {
    return weatherOverride;
}

export function setWeatherMode(mode) {
    const selected=typeof mode==='string'?mode.toLowerCase():'auto';
    weatherOverride=VALID_WEATHER_MODES.has(selected)?selected:'auto';
    if (typeof localStorage !== 'undefined') {
        try { localStorage.setItem('chaua-weather-mode', weatherOverride); } catch {}
    }
}

export function journeyRain(distance, tutorial = false) {
    if (weatherOverride === 'storm') return 1.0;
    if (weatherOverride === 'rain') return 0.85;
    if (weatherOverride === 'summer' || weatherOverride === 'winter' || weatherOverride === 'autumn' || weatherOverride === 'spring') return 0;
    if (tutorial || distance?.tutorial) return 0;
    if (distance && typeof distance==='object') return visualWeights(distance)[2]*.85;
    if (distance <= rainStart || distance >= rainEnd) return 0;
    return smoothstep(Math.min(distance - rainStart, rainEnd - distance) / fadeDistance);
}

export function journeyStorm(distance, mode, tutorial = false) {
    if (weatherOverride === 'storm') return 1.0;
    if (weatherOverride !== 'auto') return 0;
    if (tutorial || distance?.tutorial || (mode ?? distance?.mode) !== 'aventura') return 0;
    if (distance && typeof distance==='object') {
        const autumn=visualWeights(distance)[2];
        return smoothstep(Math.max(0,(autumn-.30)/.7))*.58;
    }
    const start = rainStart + 1100;
    const end = rainEnd - 1100;
    return smoothstep(Math.min(distance - start, end - distance) / 700);
}

// WORLD PHYSICS ONLY. Visual menu overrides (sun, storm, autumn, etc.)
// must never modify moving hazards, encounters or deterministic replays.
// The deterministic route-relative curve includes the challenge storm term;
// it never depends on the player's visual weather selection.
export function physicsWind(distance,mode,tutorial=false){
    if(tutorial || !Number.isFinite(distance))return 0;
    distance=journeyReferenceDistance(distance,mode);
    const gustStart=JOURNEY[2].start+600;
    const gustEnd=JOURNEY[2].start+3700;
    const gust=smoothstep(Math.min(distance-gustStart,gustEnd-distance)/900);
    if(mode!=='aventura')return gust;
    const stormStart=rainStart+1100,stormEnd=rainEnd-1100;
    const storm=smoothstep(Math.min(distance-stormStart,stormEnd-distance)/700);
    return Math.max(gust,storm);
}

// Signed vertical gust from the route, independent of the display preset.
export function flightGust(distance,mode,tutorial=false){
    const envelope=physicsWind(distance,mode,tutorial);
    if(!envelope)return 0;
    const travel=journeyReferenceDistance(distance,mode);
    const phase=travel*Math.PI/700;
    return envelope*(Math.sin(phase)*.75+Math.sin(phase*2.3)*.25);
}

export function journeyWind(distance, mode, tutorial = false) {
    if (weatherOverride === 'autumn') return 0.75;
    if (weatherOverride === 'storm') return 0.85;
    if (weatherOverride === 'winter') return 0.45;
    if (weatherOverride === 'summer') return 0.20;
    if (weatherOverride === 'spring') return 0.25;
    if (weatherOverride === 'rain') return 0.35;
    if (tutorial || distance?.tutorial) return 0;
    if (distance && typeof distance==='object') {
        const w=visualWeights(distance);
        return w[0]*.20+w[1]*.20+w[2]*.75+w[3]*.45;
    }
    return physicsWind(distance,mode,tutorial);
}

export function journeyFog(distance, tutorial = false) {
    if (weatherOverride === 'rain') return 0.6;
    if (weatherOverride === 'storm') return 0.4;
    if (weatherOverride === 'winter') return 0.5;
    if (weatherOverride !== 'auto' || tutorial || distance?.tutorial) return 0;
    if (distance && typeof distance==='object') {
        const w=visualWeights(distance);
        return w[0]*.52+w[1]*.10+w[2]*.32+w[3]*.55;
    }
    return 1 - smoothstep(distance / 2900);
}

// Two natural pulses from one deterministic discharge. The same envelope
// lights the background and, after actors are drawn, the entire flight scene.
export function lightningFlashStrength(time, storm=1, reduced=false) {
    if (storm<=.05||reduced)return 0;
    const strike=lightningStrikeAt(time);
    if(!strike.active)return 0;
    const phase=strike.phase;
    let flash=0;
    if(phase<.35)flash=Math.sin(phase/.35*Math.PI);
    else if(phase>=.42&&phase<.75)flash=Math.sin((phase-.42)/.33*Math.PI)*.72;
    return flash>.01?Math.min(1,flash*storm):0;
}

// Rain is a light procedural atmosphere, never a spritesheet or a bank of
// opaque white lines. Coordinates are deterministic in active flight time.
const rainWrap=(value,span)=>((value%span)+span)%span;
const rainClamp=x=>Math.min(1,Math.max(0,Number.isFinite(x)?x:0));
const rainScratch=[];
const RAIN_BANDS_FG_LOW = Object.freeze([{depth:1,count:10}]);
const RAIN_BANDS_FG_NORM = Object.freeze([{depth:1,count:38}]);
const RAIN_BANDS_BG_LOW = Object.freeze([{depth:.40,count:18},{depth:.73,count:28}]);
const RAIN_BANDS_BG_NORM = Object.freeze([{depth:.40,count:68},{depth:.73,count:104}]);
const rainDropSheets = new Map();
const RAIN_DROP_SCALE = 2;
const RAIN_BAND_SPECS = Object.freeze([
 {foreground:false,depth:.40},
 {foreground:false,depth:.73},
 {foreground:true,depth:1}
]);
export function rainDropSheetSpec(tiltStep) {
 const tilt = tiltStep / 8;
 const maxLength = 21;
 const sidewaysMax = tilt * maxLength;
 const pad = 5;
 const minX = Math.floor(Math.min(0, sidewaysMax * .22, sidewaysMax * .42) - pad);
 const maxX = Math.ceil(Math.max(0, sidewaysMax * .22, sidewaysMax * .42) + pad);
 const cellW = Math.max(16, maxX - minX);
 return { tilt, cellW, cellH: 30, ox: -minX, oy: 4, scale: RAIN_DROP_SCALE, bands: RAIN_BAND_SPECS };
}
function renderRainBands(c,w,h,time,rain,storm,wind,low,foreground=false,speed=250,motion=null){
 if(w<=0||h<=0)return;
 if(c?.isPixiSink!==true||typeof c.emitRainDrop!=='function')return;
 const bands=foreground?(low?RAIN_BANDS_FG_LOW:RAIN_BANDS_FG_NORM):
  (low?RAIN_BANDS_BG_LOW:RAIN_BANDS_BG_NORM);
 // Similar density on laptop and portrait viewports, without letting a huge
 // canvas spawn an unbounded number of raindrops.
 const areaScale=Math.max(.65,Math.min(1.45,Math.sqrt(w*h/(960*640))));
 // Motion values are constant for the entire paint call; do not repeat
 // optional property reads and multiplications for every rain drop.
 const stormTravel=motion?.storm??time*storm;
 const windTravel=motion?.wind??time*wind;
 const speedTravel=motion?.speed??time*speed;
 const tiltSlope=-(wind*.55+storm*.26+speed*.0016);
 const tiltStep=Math.round(tiltSlope*8);
 const squall=1+storm*.12*Math.sin(time*.76+stormTravel*.22);
 for(const {depth,count} of bands){
  const visibleCount=Math.max(1,Math.round(count*areaScale*(1+storm*.55)));
  const driftX=(time*14+windTravel*48+stormTravel*14)*depth;
  const opacity=rainClamp((rain*(foreground?.68:.37+depth*.32)+storm*.10)*squall);
  const bandRow=foreground?2:(depth<.6?0:1);
  const baseA=230+depth*270,baseB=stormTravel*120+speedTravel*.1;
  for(let i=0;i<visibleCount;i++){
   const seed=(i+1)*67.17+depth*119.7;
   const y=rainWrap(seed*11.17+time*(baseA+(i%4)*27)+baseB,h+64)-32;
   const x=rainWrap(seed*23.79-driftX,w+64)-32;
   c.emitRainDrop(tiltStep,i%3,bandRow,x,y,opacity,foreground);
  }
 }
}

// Ground contact: a few shallow expanding ellipses instead of circles that
// look like airborne bubbles. They are drawn below characters and HUD.
export function drawRainRipples(c,w,h,time,rain,storm,low,reduced=false){
 if(reduced||rain<=0||w<=0||h<=0)return;
 if(c?.isPixiSink!==true||typeof c.emitVfx!=='function')return;
 const count=low?4:9;
 for(let i=0;i<count;i++){
  const phase=rainWrap(time*(1.2+storm*.37)+i*.417,1);
  const x=rainWrap(i*173.6+24,w);
  const y=h-20-(i*17.1)%33;
  const q=Math.min(3,Math.floor(phase*4));
  c.emitVfx('ripples',q*24,0,24,16,x-10,y-6.5,20,13,rain*(1-phase)*.30);
 }
}

// A handful of tiny impacts on a known material face; kept separate from
// the atmospheric particles so that trees can emit water without extra art.
export function drawSurfaceRainImpacts(c,x,y,wet,time,seed=0,low=false,reduced=false){
 if(wet<=.03||reduced)return;
 if(c?.isPixiSink!==true||typeof c.emitVfx!=='function')return;
 const count=low?2:4;
 for(let i=0;i<count;i++){
  const phase=rainWrap(time*(1.5+(i%3)*.19)+seed*.37+i*.28,1);
  const sx=x+(i-(count-1)*.5)*12;
  const sy=y-(1-phase)*6;
  const q=Math.min(3,Math.floor(phase*4));
  c.emitVfx('impacts',q*16,0,16,12,sx-5.5,sy-4,11,8,wet*(1-phase)*.58);
 }
}

// Distant rain with a narrow atmospheric wash, near-bluish shadows, droplets
// and ground contact. Keeps tint restrained so the authored forest survives.
export function drawJourneyRain(context,width,height,time,rain,reduced,lowDetail,storm=0,wind=0,speed=250,motion=null){
 if(rain<=0||width<=0||height<=0||reduced)return;
 if(context?.isPixiSink!==true)return;
 renderRainBands(context,width,height,time,rain,storm,wind,lowDetail,false,speed,motion);
 drawRainRipples(context,width,height,time,rain,storm,lowDetail,reduced);
}

// Foreground is deliberately sparse: actors, pickups and hazards must remain
// legible. In low/reduced modes unnecessary close droplets are suppressed.
export function drawForegroundRain(context,width,height,time,rain,reduced,lowDetail,storm=0,wind=0,speed=250,motion=null){
 if(reduced||rain<=0)return;
 renderRainBands(context,width,height,time,rain,storm,wind,lowDetail,true,speed,motion);
}

// A few long gusts remain legible against both green foliage and white winter
// mountains. Two batched strokes, bounded particle count, active scene clock.
export function drawWindGusts(c,w,h,time,wind,low=false,reduced=false,motion=null,gust=0){
 if(wind<=.01||reduced||w<=0||h<=0)return;
 if(c?.isPixiSink!==true||typeof c.emitVfx!=='function')return;
 const count=low?3:7;
 const sway=Math.sin(time*1.7)**2;
 wind=Math.max(wind,Math.abs(gust));
 const angle=-gust*.34;
 const aOuter=wind*(.25+.09*sway),aInner=wind*(.49+.12*sway);
 const posY=rainScratch;
 for(let i=0;i<count;i++){
  const x=w+180-rainWrap(i*173.7+time*180+(motion?.wind??time*wind)*90,w+360);
  const y=45+rainWrap(i*97.1+Math.sin(time*.6+i)*12,Math.max(1,h-90));
  const length=80+wind*65+(i%3)*16;
  const slot=posY[i]||(posY[i]={});
  slot.x=x-length*1.071;slot.y=y-20;slot.w=length*1.143;slot.h=40;
 }
 for(let i=0;i<count;i++){const s=posY[i];c.emitVfx('gusts',0,0,320,80,s.x,s.y,s.w,s.h,aOuter,angle);}
 for(let i=0;i<count;i++){const s=posY[i];c.emitVfx('gusts',0,80,320,80,s.x,s.y,s.w,s.h,aInner,angle);}
}
