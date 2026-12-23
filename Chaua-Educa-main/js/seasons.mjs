import {getWeatherMode,journeyRain,journeyStorm} from './weather.mjs';
import {seasonFromFlight} from './climate-timeline.mjs';
import {drawSnowfall} from './winter-vfx.mjs';

const wrap=(value,span)=>((value%span)+span)%span;

const SEASON_SCRATCH={from:0,to:0,mix:1};
function fixedSeason(index,out){
 if(out){out.from=index;out.to=index;out.mix=1;return out;}
 return {from:index,to:index,mix:1};
}
export function journeySeason(game,out=null) {
 const wm = getWeatherMode();
 if (wm === 'spring') return fixedSeason(0,out);
 if (wm === 'autumn') return fixedSeason(2,out);
 if (wm === 'winter') return fixedSeason(3,out);
 if (wm === 'summer') return fixedSeason(1,out);

 // A single calibrated clock determines every season. Do not accept the
 // historical world-distance argument: it selected an unrelated season order.
 if(!game || typeof game!=='object')
  throw new TypeError('journeySeason requires the current Game flight state');
 if(game.tutorial)return fixedSeason(0,out);
 return seasonFromFlight(game,out);
}

export function drawSeasonParticles(c,atlas,w,h,time,game,reduced,low,wind=0,motion=null){
 if(reduced)return;
 const state=journeySeason(game,SEASON_SCRATCH);
 const wFrom=1-state.mix,wTo=state.mix;
 const weight3=(state.from===3?wFrom:0)+(state.to===3?wTo:0);
 const driftOffset=game.distance||0;
 // Snow shares the exact winter weight used by terrain, animals and lighting.
 // The original atlas contains only petals and leaves, not snow textures.
 drawSnowfall(c,w,h,time,weight3,reduced,low,wind,false,motion);
 if(!atlas)return;
 const emit=c?.isPixiSink===true&&typeof c.emitSeasonSprite==='function'?c.emitSeasonSprite:null;
 if(!emit)return;
 const cell=(atlas.naturalWidth||atlas.width)/2;
 const drift=motion?.wind??time*wind;
 // Rain and storm are independent weather modes, not seasons. Suppress
 // decorative petals/foliage under severe precipitation instead of silently
 // remapping storm to winter or rain to autumn.
 const rain=journeyRain(game,game.tutorial),storm=journeyStorm(game,game.mode,game.tutorial);
 const r=Math.max(0,Math.min(1,(rain-.5)/.35));
 const t=Math.max(0,Math.min(1,(storm-.3)/.5));
 const suppression=Math.max(r*r*(3-2*r),t*t*(3-2*t));
 const w0=((state.from===0?wFrom:0)+(state.to===0?wTo:0))*(1-suppression);
 const w2=((state.from===2?wFrom:0)+(state.to===2?wTo:0))*(1-suppression*.85);
 if(w0>.004){
  const count=low?3:7,layerAlpha=Math.min(0.92,w0*.85);
  for(let i=0;i<count;i++){
   const size=30+(i%4)*4;
   const phase=i*2.1;
   const travel=time*(9+i%3*3)+driftOffset*.017+drift*8;
   const x=w+48-wrap(i*147.7+travel,w+96)+Math.sin(time*.72+phase)*16;
   const y=wrap(i*97.4+time*(16+i%4*5),h+80)-40;
   const rot=Math.sin(time*.92+phase)*.68+wind*.16;
   const sxScale=.79+.21*Math.sin(time*1.3+phase);
   const frame=i%2;
   emit(atlas,(frame%2)*cell,Math.floor(frame/2)*cell,cell,cell,x,y,size*sxScale/cell,size/cell,rot,layerAlpha);
  }
 }
 if(w2>.004){
  const count=low?7:14,layerAlpha=Math.min(0.92,w2*.85);
  for(let i=0;i<count;i++){
   const size=38+(i%4)*4;
   const phase=i*1.73;
   const travel=time*(19+i%3*5)+driftOffset*.028+drift*34+(motion?.leafDrift??0)*(1+i%3*.18);
   const x=w+48-wrap(i*147.7+travel,w+96)+Math.sin(time*1.05+phase)*19;
   const fall=time*(25+i%4*8)+(motion?.leafFall??0)*(1+i%3*.24);
   const y=wrap(i*97.4+fall,h+80)-40+Math.sin(time*1.25+phase)*9;
   const rot=time*.36+Math.sin(time*1.55+phase)*.95+(motion?.leafTurn??0)*(i%2?-1:1);
   const sxScale=.75+.25*Math.sin(time*1.65+phase);
   const frame=2+(i%2);
   emit(atlas,(frame%2)*cell,Math.floor(frame/2)*cell,cell,cell,x,y,size*sxScale/cell,size/cell,rot,layerAlpha);
  }
 }
}
