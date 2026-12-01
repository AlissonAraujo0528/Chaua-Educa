import test from 'node:test';
import assert from 'node:assert/strict';
import {parrotAction,hawkAction,hawkStrikeFrame,hawkWindupPitch,ACTION_TIMINGS} from '../Chaua-Educa-main/js/action-states.mjs';
import {ACTION_SHEET_DEFS,drawActionSheet} from '../Chaua-Educa-main/js/action-sheets.mjs';
import {snakeA2Pose} from '../Chaua-Educa-main/js/snake-a2.mjs';
test('all parrot and hawk atlas definitions match authored bundle dimensions',()=>{
 assert.equal(Object.keys(ACTION_SHEET_DEFS).length,6);
 assert.deepEqual(Object.values(ACTION_SHEET_DEFS).map(v=>v.columns*v.rows),[8,2,6,8,4,6]);
 assert.ok(Object.values(ACTION_SHEET_DEFS).every(v=>v.path.startsWith('../public/')&&v.cell>=256));
});
test('parrot flight, shield contact and fatal impact never mix their states',()=>{
 assert.equal(parrotAction({wing:.8,time:0}).sheet,'parrot-flight');
 assert.equal(parrotAction({wing:0}).state,'gliding');
 assert.equal(parrotAction({reaction:.24}).sheet,'parrot-bite');
 assert.equal(parrotAction({reaction:.24,reduced:true}).sheet,'parrot-flight');
 assert.equal(parrotAction({reaction:.24,shieldHitAge:.11}).state,'shield-rebound');
 assert.equal(parrotAction({shieldHitAge:.11}).state,'shield-rebound');
 assert.equal(parrotAction({defeated:true,impactProgress:.7}).state,'impact');
 assert.equal(parrotAction({defeated:true,impactProgress:1}).state,'stunned');
 assert.equal(parrotAction({defeated:true,impactProgress:1}).frame,3);
 for(const progress of [0,.10,.30,.50,.70,.90,1]){
   assert.ok(parrotAction({defeated:true,impactProgress:progress}).frame<=3,
     'fatal hit played authored recovery poses 4/5');
 }
 assert.equal(parrotAction({shieldHitAge:.29}).frame,5,
   'shield impact should still complete the recovery poses');
 assert.ok(ACTION_TIMINGS.parrotImpact>ACTION_TIMINGS.parrotRecoil);
 assert.ok(ACTION_TIMINGS.shieldRebound<ACTION_TIMINGS.parrotImpact);
 assert.equal(parrotAction({reduced:true,defeated:true}),null);
 assert.equal(parrotAction({perched:true}),null);
 assert.equal(parrotAction({landing:.5}),null);
 assert.equal(parrotAction({shieldHitAge:.31}).state,'gliding');
});
test('predator keeps original dive/glide and switches to daze only after shield',()=>{
 assert.equal(hawkAction({warning:1.1},1),null);
 assert.equal(hawkAction({warning:0,phase:'crossing'},1).state,'flight');
 assert.equal(hawkAction({warning:0,dive:true},1),null);
 assert.equal(hawkAction({warning:0,phase:'leaving'},1).state,'flight');
 assert.equal(hawkAction({retreat:true,dazed:true,retreatTime:0}).state,'shield-impact');
 assert.equal(hawkAction({retreat:true,dazed:true,retreatTime:.4}).state,'stunned');
 assert.equal(hawkAction({retreat:true,dazed:true,retreatTime:1.2}).state,'dazed-exit');
 assert.equal(hawkAction({retreat:true,dazed:true,retreatTime:.4},1,true),null);
});
test('snake phases use the A2 artwork states only',()=>{
 for(const [state,expected] of [['warning','alert'],['windup','windup'],['striking','strike'],['recovering','recover'],['spent','spent']]){
  const pose=snakeA2Pose({phase:state,phaseAge:.1,warningAge:.1});
  assert.equal(pose.state,expected);assert.ok(['idle','attack','stunned'].includes(pose.key));
 }
 assert.equal(snakeA2Pose({retreat:true,dazed:true,retreatTime:.6}).key,'stunned');
});
test('missing required action atlas fails clearly instead of switching to old sprites',()=>{
 assert.throws(()=>drawActionSheet(null,'hawk-flight',0,0,0,32,32),/Required action atlas/);
});

test('hawk pose weights are continuous across every wing frame boundary',()=>{
 const weights=t=>{const a=hawkAction({id:0},t,false),w=Array(8).fill(0);w[a.frame]+=1-a.blend;w[a.next]+=a.blend;return w;};
 for(let i=1;i<=16;i++){
  const a=weights(i/8-1e-8),b=weights(i/8+1e-8);
  assert.ok(a.every((v,k)=>Math.abs(v-b[k])<1e-6));
 }
});

test('hawk winds up early, shows its talons and recovers after passing the player',()=>{
 const hawk={x:500,y:320,phase:'crossing',warning:0};
 assert.equal(hawkStrikeFrame(hawk,220),0);
 assert.equal(hawkStrikeFrame({...hawk,x:355},220),1);
 assert.equal(hawkStrikeFrame({...hawk,x:245},220),2);
 assert.equal(hawkStrikeFrame({...hawk,x:200},220),3);
 assert.equal(hawkStrikeFrame({...hawk,x:521},220),null);
 assert.equal(hawkStrikeFrame({...hawk,x:130,phase:'leaving',harmless:true},220),3);
 assert.equal(hawkStrikeFrame({...hawk,x:99,phase:'leaving',harmless:true},220),null);
 assert.equal(hawkStrikeFrame({...hawk,attackX:220,y:40},420),0);
 assert.equal(hawkStrikeFrame({...hawk,warning:1},220),null);
 assert.equal(hawkStrikeFrame(hawk,220,true),2);
 assert.equal(hawkStrikeFrame({...hawk,retreat:true},220,true),null);
});

test('the parrot finishes a wingbeat on its glide frame and uses two registered bite poses',()=>{
 assert.equal(parrotAction({wing:.01}).frame,parrotAction({wing:0}).frame);
 assert.equal(parrotAction({reaction:.25}).frame,0);
 assert.equal(parrotAction({reaction:.14}).frame,1);
 assert.equal(parrotAction({reaction:.08}).sheet,'parrot-flight');
});
test('the hawk rolls into its windup without a pitch jump at its pose boundaries',()=>{
 const pitch=x=>hawkWindupPitch({x,attackX:220},220);
 assert.ok(Math.abs(pitch(520))<1e-8&&Math.abs(pitch(410))<1e-8);
 assert.ok(pitch(465)<-.17);
});
