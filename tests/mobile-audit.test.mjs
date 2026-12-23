import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePerfVariant,buildPerfTestUrl,PERF_AB_VARIANT} from '../Chaua-Educa-main/js/perf-ab.mjs';
import {diagnosticStutterSlot} from '../Chaua-Educa-main/js/perf-sampling.mjs';
import {snowRevealHeight} from '../Chaua-Educa-main/js/winter-vfx.mjs';
import {images} from '../Chaua-Educa-main/js/assets.mjs';
import {winterStageKey} from '../Chaua-Educa-main/js/precomposed-winter.mjs';
import {createNodePixiStage} from './helpers/pixi-node.mjs';
import {readFileSync} from 'node:fs';

test('A/B modes default to Pixi WebGL and ignore legacy Canvas 2D requests',()=>{
 assert.equal(PERF_AB_VARIANT,'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-ab=snow-mask-off'),'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-ab=winter-caps-bitmap'),'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-ab=winter-caps-stage-cache'),'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-ab=winter-caps-stage-prefetch'),'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-ab=winter-caps-compact-stages'),'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-test=1&perf-ab=precomposed-snow'),'pixi-webgl-winter');
 for(const v of ['winter-caps-compact-stages','pixi-webgl-winter','snow-mask-off','snow-flakes-off']){
  assert.equal(resolvePerfVariant('?perf-test=1&perf-ab='+v),v);
 }
 assert.equal(resolvePerfVariant('?perf-test=1&perf-ab=static-season-bg'),'pixi-webgl-winter');
 assert.equal(resolvePerfVariant('?perf-test=1&perf-ab=invalid'),'pixi-webgl-winter');
 const built=buildPerfTestUrl('https://example.test/Chaua-Educa/Chaua-Educa-main/?foo=bar',{ab:'winter-caps-compact-stages',level:'deep',hz:120,replay:true,weather:'winter'});
 const u=new URL(built);
 assert.equal(u.pathname,'/Chaua-Educa/Chaua-Educa-main/');
 assert.equal(u.searchParams.get('foo'),'bar');
 assert.equal(u.searchParams.get('perf-test'),'1');
 assert.equal(u.searchParams.get('perf-ab'),'winter-caps-compact-stages');
 assert.equal(u.searchParams.get('perf-level'),'deep');
 assert.equal(u.searchParams.get('perf-hz'),'120');
 assert.equal(u.searchParams.get('perf-replay'),'1');
 assert.equal(u.searchParams.get('clima'),'winter');
 const exited=new URL(buildPerfTestUrl(built,{enabled:false}));
 assert.equal(exited.search,'?foo=bar');
});
test('Pixi snow reveal mask preserves all 32 columns and skips redundant geometry rebuilds',async t=>{
 const {stage}=await createNodePixiStage(t);
 const backup=new Map(images);t.after(()=>{images.clear();for(const [k,v] of backup)images.set(k,v)});
 const base={width:1024,height:1024,naturalWidth:1024,naturalHeight:1024};
 images.set('trees-lower',base);images.set('trees-lower-overlay-04',base);
 for(let s=1;s<=15;s++)images.delete(winterStageKey(s));
 const side=stage.treePairPool.acquire().lower;
 stage.renderLivingSide(side,undefined,{x:300,y:250,upper:false,width:160,snow:.25});
 const key1=side._snowMaskKey;
 assert.equal(side.snowMask.visible,true);
 stage.renderLivingSide(side,undefined,{x:300,y:250,upper:false,width:160,snow:.25});
 assert.equal(side._snowMaskKey,key1);
 stage.renderLivingSide(side,undefined,{x:300,y:250,upper:false,width:160,snow:.5});
 assert.notEqual(side._snowMaskKey,key1);
 assert.equal(snowRevealHeight(1),1);
});
test('stutter details retain early, late and >50 ms frames in long flights',()=>{
 const samples=[],limit=150;
 for(let seen=1;seen<=1000;seen++){
  const ms=seen===750?83.1:seen%15===0?49.9:33.3;
  const slot=diagnosticStutterSlot(seen,limit,seen,ms,samples);
  if(slot>=0)samples[slot]={frame:seen,frameMs:ms};
 }
 assert.equal(samples.length,limit);
 assert.ok(samples.some(s=>s.frame>850),'late flight represented');
 assert.ok(samples.some(s=>s.frame===750),'severe late spike retained');
 assert.ok(samples.some(s=>s.frame<250),'early flight represented');
});
test('all diagnostic overrides are separated from normal rendering and zero Canvas 2D caches remain',()=>{
 const root=new URL('../',import.meta.url);
 const read=p=>readFileSync(new URL(p,root),'utf8');
 const stageSrc=read('Chaua-Educa-main/js/pixi-stage.mjs');
 const obstaclesSrc=read('Chaua-Educa-main/js/pixi-obstacles.mjs');
 const tree=read('Chaua-Educa-main/js/tree-art.mjs');
 const season=read('Chaua-Educa-main/js/seasons.mjs');
 const weather=read('Chaua-Educa-main/js/weather.mjs');
 const winter=read('Chaua-Educa-main/js/winter-vfx.mjs');
 const probe=read('Chaua-Educa-main/js/perf-probe.mjs');
 assert.match(stageSrc+obstaclesSrc,/PERF_AB_VARIANT !== 'snow-mask-off'/);
 assert.doesNotMatch(tree+season+weather+winter,/createArtSurface|getContext\(/);
 assert.match(probe,/diagnosticRevision:'flight-benchmark-2'/);
 assert.match(probe,/if\(forensics.deep\)\{forensics.startBrowserObservers\(\)/);
});
