import {loadImage} from './image-loader.mjs';
import {PERF_AB_VARIANT, WINTER_EAGER_CONTROL} from './perf-ab.mjs';
import {PRECOMPOSED_SNOW_ACTIVE,winterStageKey} from './precomposed-winter.mjs';
import {ASSET_CATALOG,BASE_ASSETS,LEGACY_SNOW_ASSETS,WINTER_STAGE_ASSETS} from './asset-manifest.mjs';

export const STREAM_WINTER_STAGES=PRECOMPOSED_SNOW_ACTIVE&&PERF_AB_VARIANT!=='winter-caps-compact-stages'&&!WINTER_EAGER_CONTROL;
const winterAssets=PRECOMPOSED_SNOW_ACTIVE?WINTER_STAGE_ASSETS:{};
export const ASSET_PATHS=Object.fromEntries(Object.entries({
 ...BASE_ASSETS,...LEGACY_SNOW_ASSETS,...winterAssets,
}).map(([key,entry])=>[key,entry.path]));
export const STARTUP_ASSET_KEYS=Object.freeze([
 ...Object.keys(BASE_ASSETS),
 ...(STREAM_WINTER_STAGES?[winterStageKey(1),winterStageKey(2)]:Object.keys(winterAssets)),
]);
export const images=new Map();

export function loadCatalogAsset(key,representation='bitmap',errorLabel=`Não foi possível carregar ${key}`){
 const {path,width,height,sha256}=ASSET_CATALOG[key];
 const url=new URL(path,import.meta.url);
 if(key.startsWith('winter-caps-')&&sha256)url.searchParams.set('v',sha256.slice(0,12));
 return loadImage(url.href,{width,height,representation,errorMessage:`${errorLabel}: ${url}`});
}

let pending;
export function loadAssets(){
 if(typeof Image==='undefined')return Promise.resolve([]);
 if(pending)return pending;
 pending=Promise.all(STARTUP_ASSET_KEYS.map(async key=>[
  key,await loadCatalogAsset(key),
 ])).then(entries=>{
  for(const [key,image] of entries)images.set(key,image);
  return entries.map(([,image])=>image);
 }).catch(error=>{pending=null;throw error;});
 return pending;
}
