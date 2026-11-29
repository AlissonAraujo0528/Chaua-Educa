// Test-only switches, deliberately ignored on ordinary game links.
export const PERF_AB_OPTIONS=Object.freeze([
 'baseline',
 'direct-snow',
 'precomposed-snow',
 'winter-caps-bitmap',
 'winter-caps-stage-cache',
 'winter-caps-stage-prefetch',
 'winter-caps-compact-stages',
 'compact-batched-flakes',
 'pixi-webgl-winter',
 'snow-mask-off',
 'snow-flakes-off',
 'static-season-bg',
 'legacy-snow-clips',
 'legacy-snow-rebuild'
]);
export function resolvePerfVariant(search='') {
 const params=new URLSearchParams(search);
 if(params.get('perf-test')!=='1')return 'pixi-webgl-winter';
 const requested=params.get('perf-ab')||'pixi-webgl-winter';
 if(requested==='precomposed-snow')return 'pixi-webgl-winter';
 return PERF_AB_OPTIONS.includes(requested)?requested:'pixi-webgl-winter';
}
export function buildPerfTestUrl(currentHref='http://127.0.0.1/',options={}){
 const url=new URL(currentHref);
 const clearKeys=['perf-test','perf-ab','perf-level','perf-hz','perf-replay','perf-seasonal','perf-wet-food','perf-winter','perf-scene','clima','weather'];
 for(const key of clearKeys)url.searchParams.delete(key);
 if(options.enabled===false)return url.toString();
 url.searchParams.set('perf-test','1');
 const requestedAb=options.ab==='precomposed-snow'?'pixi-webgl-winter':options.ab;
 const ab=PERF_AB_OPTIONS.includes(requestedAb)?requestedAb:'pixi-webgl-winter';
 url.searchParams.set('perf-ab',ab);
 if(options.level==='deep')url.searchParams.set('perf-level','deep');
 if(Number(options.hz)===120)url.searchParams.set('perf-hz','120');
 if(options.replay)url.searchParams.set('perf-replay','1');
 const weather=typeof options.weather==='string'?options.weather.toLowerCase():'';
 if(['winter','storm','rain','autumn','summer','spring'].includes(weather)){
  url.searchParams.set('clima',weather);
 }
 return url.toString();
}
const pageSearch=new URLSearchParams(typeof location==='undefined'?'':location.search);
export const WINTER_EAGER_CONTROL=pageSearch.get('perf-test')==='1'&&pageSearch.get('perf-winter')==='eager';
export const PERF_AB_VARIANT=typeof location==='undefined'?'pixi-webgl-winter':resolvePerfVariant(location.search);
