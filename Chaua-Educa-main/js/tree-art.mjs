import {WINTER_CAP_ART} from './winter-cap-data.mjs';
import {images} from './assets.mjs';
import {PRECOMPOSED_SNOW_COMPACT_STAGES,winterCapFrame,winterCapKey,winterStageFrame,winterStageKey} from './precomposed-winter.mjs';

const COMPACT_STAGE_PACKED_SCRATCH=[0,0,0,0,0];
export function resolveWinterCapArt(c,kind,stage,variant){
 if(PRECOMPOSED_SNOW_COMPACT_STAGES){
  if(stage>0&&Number.isInteger(c?.winterDisplayStage))stage=c.winterDisplayStage;
  // Stage 15 for living trunks is supplied by the full-snow source atlas.
  if(stage===WINTER_CAP_ART.stages-1&&kind!=='special')return null;
  const f=winterStageFrame(kind,stage,variant);
  if(!f)return null;
  COMPACT_STAGE_PACKED_SCRATCH[0]=stage;
  COMPACT_STAGE_PACKED_SCRATCH[1]=f[0];
  COMPACT_STAGE_PACKED_SCRATCH[2]=f[1];
  COMPACT_STAGE_PACKED_SCRATCH[3]=f[2];
  COMPACT_STAGE_PACKED_SCRATCH[4]=f[3];
  return {packed:COMPACT_STAGE_PACKED_SCRATCH,image:images.get(winterStageKey(stage))||null};
 }
 const packed=winterCapFrame(kind,stage,variant);
 return {packed,image:packed?images.get(winterCapKey(packed[0]))||null:null};
}

export const winterStageCacheMetrics={
 copies:0,
 predecodedHits:0,
 syncCopies:0,
 fallbacks:0,
 activeStage:null,
 activePage:null,
 onCopy:null,
 onPrefetch:null
};

export function resetWinterPrefetchFailures(){}
export function maybePrefetchFirstWinterStage(){}

export const snowCapMetrics={rebuilds:0,hits:0,directDraws:0};
export const TREE_CELL = 256;
export const TREE_CAP_Y = 8;
export const TREE_CORE_WIDTH = 128;
export const TREE_VARIANTS = Object.freeze(['rot', 'hollow', 'moss', 'vine']);
export const TREE_VARIANT_INDEX = Object.freeze({rot: 0, hollow: 1, moss: 2, vine: 3});
export const TREE_SPLICES = [181, 180, 180, 182];
