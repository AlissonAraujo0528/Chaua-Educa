// Visual-only state resolver: the 120 Hz simulation, hitboxes and scoring are unchanged.
// Each state is derived from the simulation clock; no per-frame mutable timers.
const clamp = value => Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
const frame = (count, progress) => Math.min(count-1,Math.floor(clamp(progress)*count));
const GLIDE_FRAME=7;
export const HAWK_ATTACK_DISTANCE=Object.freeze({prepare:300,spread:190,contact:95,recover:120});
// Recovery frames must never reuse the spiral-eyed, fatal knockout artwork.
export const SHIELD_REBOUND_FRAMES=Object.freeze([0,1,4,5]);
// The actual impact motion finishes quickly, then the authored final dazed
// pose remains visible until the Game Over dialog. Shield recovery is separate.
export const ACTION_TIMINGS = Object.freeze({
 parrotImpact:1.2,
 parrotRecoil:.32,
 shieldRebound:.30,
 hawkStun:1.05,
 hawkRetreat:2,
 snakeDaze:.85,
 biteOpen:.09,
 biteClose:.07,
 fruitReaction:.26,
 featherFade:.48,
 pepperFade:.36
});
export function parrotAction(p = {}) {
 if(p.perched||p.landing!==null&&p.landing!==undefined||p.surprise)return null;
 if(p.reduced)return p.defeated?null:{state:'gliding',sheet:'parrot-flight',frame:3,progress:0};
 if(p.defeated){
   const progress=clamp(p.impactProgress||0);
   // Authored impact frames 0..3 go from surprise to spiral-eyed daze.
   // Frames 4 and 5 are RECOVERY poses and must never occur on a fatal hit.
   return {state:progress>=1?'stunned':'impact',sheet:'parrot-impact',
     frame:Math.min(3,Math.floor(progress*4))};
 }
 if(Number.isFinite(p.shieldHitAge)&&p.shieldHitAge>=0&&p.shieldHitAge<ACTION_TIMINGS.shieldRebound)
   return {state:'shield-rebound',sheet:'parrot-impact',frame:SHIELD_REBOUND_FRAMES[frame(SHIELD_REBOUND_FRAMES.length,p.shieldHitAge/ACTION_TIMINGS.shieldRebound)]};
 const biteAge=ACTION_TIMINGS.fruitReaction-(p.reaction||0);
 if(biteAge<ACTION_TIMINGS.biteOpen+ACTION_TIMINGS.biteClose)
   return {state:'bite',sheet:'parrot-bite',frame:biteAge<ACTION_TIMINGS.biteOpen?0:1};
 const t=Number.isFinite(p.time)?p.time:0;
 const wing=Number.isFinite(p.wing)?p.wing:0;
 return {state:wing>0?'flapping':'gliding',sheet:'parrot-flight',
   frame:wing>0?frame(8,1-wing):GLIDE_FRAME,progress:wing>0?1-wing:t};
}
// Select the authored attack frames without changing the hawk collision shape.
export function hawkStrikeFrame(hawk,playerX,hit=false){
 if(hawk.retreat||hawk.warning>0)return null;
 if(hit)return hawk.harmless?null:2;
 const approach=hawk.x-(hawk.attackX??playerX);
 const timing=HAWK_ATTACK_DISTANCE;
 if(hawk.phase==='leaving')return approach>=-timing.recover?3:null;
 if(hawk.harmless||hawk.phase!=='crossing'||approach>timing.prepare)return null;
 if(approach<0)return 3;
 if(approach<=timing.contact)return 2;
 return approach<=timing.spread?1:0;
}
export function hawkWindupPitch(hawk, playerX){
 const distance=hawk.x-(hawk.attackX??playerX);
 const {prepare,spread}=HAWK_ATTACK_DISTANCE;
 const progress=clamp((prepare-distance)/(prepare-spread));
 return -.18*Math.sin(Math.PI*progress)**2;
}
export function hawkAction(e={},time=0,reduced=false) {
 if(reduced||e.warning>0)return null;
 if(e.retreat) {
   if(!e.dazed)return null;
   const t=Math.max(0,e.retreatTime||0);
   let f;
   if(t<.12) f=0;
   else if(t<.38) f=1;
   else {
     const dazedFrames=[2,3,2,4];
     f=dazedFrames[Math.floor((t-.38)*4)%dazedFrames.length];
   }
   return {state:t<.12?'shield-impact':t<1.05?'stunned':'dazed-exit',
      sheet:'hawk-stunned',frame:f,next:f,blend:0,
      angle:Math.sin(t*14)*.12,
      offsetY:Math.sin(t*10)*3.2};
 }
 if(e.dive)return null; // Preserve legacy inclined dive; reuse the same flight atlas throughout crossing AND exit.
 const t=Number.isFinite(time)?time:0;
 const position=((t*16+(e.id||0)*1.5)%8+8)%8, current=Math.floor(position), fraction=position-current;
 const phase=(position/8)*Math.PI*2;
 const offsetY=Math.sin(phase)*3.8;
 const angle=Math.cos(phase)*0.045;
 return {state:'flight',sheet:'hawk-flight',frame:current,next:(current+1)%8,blend:fraction*fraction*(3-2*fraction),angle,offsetY};
}
