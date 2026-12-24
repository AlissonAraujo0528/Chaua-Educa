import {FOREST_ART} from './forest-art-data.mjs';
import {RUNTIME_ART} from './runtime-art-data.mjs';
import {SPRITES} from './sprite-data.mjs';
import {WINTER_CAP_ART} from './winter-cap-data.mjs';

const asset = (path,width,height,frames=[]) => ({path,width,height,frames});
const grid = (path,columns,rows,cell,anchor=[cell/2,cell/2]) => ({
 ...asset(path,columns*cell,rows*cell,Array.from({length:columns*rows},(_,index)=>({
  rect:[index%columns*cell,Math.floor(index/columns)*cell,cell,cell],anchor,
 }))),columns,rows,cell,
});
const winterPath='../assets/Seasons/Winter/';
const framesOf=(frames)=>frames.map(frame=>({rect:frame.rect,anchor:frame.anchor}));

const SNAKE_HASHES=Object.freeze({
 idle:'91c1a3e253f3935fe86923c642eb918509033949f67a1cdcb1c011951b127311',
 attack:'9981f76b27ab67845b2683a06b402e85c4386593fbad6b0bd45662c6e12d1b4e',
 stunned:'d0f12f60db0bd509a74b41008a88c205d72169ac6b219524bd220763dad5a493',
 high:'85604af43f46e6df1e2a1055e5dfa16b9c1be65ece4a78554bcf8572d64e5194',
 sweep:'55dc424e1cc89756076d32d14106e72b978c25f9f899c07c260bd2a462b517dc',
});

export const ACTION_SHEET_DEFS=Object.freeze({
 'parrot-flight':{...grid('../public/parrot/fly/flight.webp',4,2,256),
  sha256:'fa7e33dcaaf62a8e8a485259da96a2b302ab7bb4465573cd5bf1b5f1bece14c7'},
 'parrot-bite':{...grid('../public/parrot/animations/bite.webp',2,1,256),
  sha256:'6733c9b3aeffe3494b859fe74af5d3cb7ee842d09be0a2b42fae188ee16c4afd'},
 'parrot-impact':{...grid('../public/parrot/animations/impact.webp',3,2,256),
  sha256:'1e468778002106325c4b509df263637bee89cfd4ba2810754583f59332c0fb67'},
 'hawk-flight':{...grid('../public/hawk/fly/flight.webp',4,2,320),
  sha256:'3bddfd278dbe6377e57fc18d36f593b0178737f08ed6b37f447e4df444c32d9b'},
 'hawk-strike':{...grid('../public/hawk/animations/strike.webp',2,2,320),
  sha256:'da6f4105fc561af38792a86fe11ddaa7f050ecb827b94cfef6c05ada06f87238'},
 'hawk-stunned':{...grid('../public/hawk/animations/stunned.webp',3,2,320),
  sha256:'3ae1b5a8fe18e8f88663c61015f2cea5c1e21a617f7b983c0366bef63bacf201'},
});
export const SNAKE_A2_GRID=Object.freeze({columns:4,rows:2,cell:384,anchorX:192,anchorY:352});
export const SNAKE_SHEET_DEFS=Object.freeze(Object.fromEntries(Object.entries({
 idle:'base/idle',attack:'attack/attack',stunned:'reactions/stunned',high:'attack/high',sweep:'attack/sweep',
}).map(([key,path])=>[key,{...grid('../public/snake/'+path+'.webp',SNAKE_A2_GRID.columns,SNAKE_A2_GRID.rows,SNAKE_A2_GRID.cell,[SNAKE_A2_GRID.anchorX,SNAKE_A2_GRID.anchorY]),sha256:SNAKE_HASHES[key]}])));

const PARALLAX_HASHES=Object.freeze({
 'spring-far':'bc13059a6b1e8aa1d72b430d31de8298fc9f64d4b264872a27422afb683cebb9',
 'spring-mid':'5d7d8946b6d8174270e308fc8ca1aa4c16b3d27162c06fed7db624291040d48b',
 'spring-floor':'eb4febeb6dbf583a8b6b6810a9790e2630932c258f109fd4b03963966007cf37',
 'summer-far':'96ce89312f8b36c0b789a075f87607da58693e30f52369d8a7387e66356799c7',
 'summer-mid':'a3aa4c86fb9c9f980a9f709e523ddd931f0fac08ee4c5d0ceaf5d367e84ef039',
 'summer-floor':'156cb3b4aa07868fc46ab1f113f2c42807aa4f48061bc24af7932df741a0624c',
 'autumn-far':'7f11697d0e4c9730fa8e3716f5060e218170a4a9ee21e87ff299f4a0b48465a3',
 'autumn-mid':'d630a81fb18e4253122cfdcd827c313898e851781dd31021ce85af837257f27e',
 'autumn-floor':'35fc38f7f01f74ceed800d4d1ee6542f05bc511a78b698dcb41720cf8855500c',
 'winter-far':'7a388f68b904de10939c4b6f8b92b7854bee60d65bcd86bff2db70f0a80b9ba4',
 'winter-mid':'9e025c7724d3feab0dd7768e869996f88674207dd27902abd293125d3a9a1ec2',
 'winter-floor':'f6375837775c8276625f2315f5eee4c0ff7fc2967b5246d30ba124dab442052d',
});
const PARALLAX_LAYERS=Object.freeze([['far',1024,576],['mid',1024,384],['floor',1024,192]]);
export const PARALLAX_SEASONS=Object.freeze(['spring','summer','autumn','winter']);

const TREE_HASHES=Object.freeze({
 'trees-lower':'98ce862784b0ab8bff6e2fd3ab80fcc5a1df690afefd678a686f86804358e820',
 'trees-upper':'5e6865a7e516bc9857c9b36d670bc8ea44f92e93b7ae55d1da95563bdf3e88e1',
 'trees-lower-snow-04':'8c44a111edfb5adb8d7b3582701b6dc98330b13d5cd0cc03a086dcfb61c359b5',
 'trees-upper-snow-04':'d2f4143140cd5cd2fd75a9d941d0e62cb39cbb895589cb5bf2936a63d856d61f',
 'trees-lower-overlay-04':'a297beeb0ab9c295f1b464fe8753b9df731a656cbf071ef75071c3c7328b76d1',
 'trees-upper-overlay-04':'7f5c1201876ad1f8f62264c76a66996495a6796ecb39de78a134ed57d2179617',
});

export const BASE_ASSETS=Object.freeze({
 'chaua-atlas':{...asset('../assets/v6/chaua-atlas.webp',1536,1536,framesOf(SPRITES.chaua.frames)),sha256:'06011fcbe7c942bb8d44d4f0ef9e856c24312c08f89b3ed2981599e85d4672dc'},
 'hawk-atlas':{...asset('../assets/v6/hawk-atlas.webp',1536,1536,framesOf(SPRITES.hawk.frames)),sha256:'4212a49506ccfed3661f7987476eb27ccfbbc306c06c1135b9862c0dd4f6773c'},
 ...Object.fromEntries(['lower','upper'].flatMap(kind=>[
  ['trees-'+kind,{...asset('../assets/v7/trees-'+kind+'.webp',1024,1024,framesOf(FOREST_ART[kind])),sha256:TREE_HASHES['trees-'+kind]}],
  ['trees-'+kind+'-snow-04',{...asset(winterPath+'trees-'+kind+'-snow-04.webp',1024,1024,framesOf(FOREST_ART[kind])),sha256:TREE_HASHES['trees-'+kind+'-snow-04']}],
 ])),
 ...Object.fromEntries(PARALLAX_SEASONS.flatMap(season=>PARALLAX_LAYERS.map(([layer,w,h])=>{
  const id=`${season}-${layer}`;
  return [`parallax-${id}`,{...asset(`../assets/v10/parallax/${id}.webp`,w,h),sha256:PARALLAX_HASHES[id]}];
 }))),
 forest:{...asset('../assets/v3/forest.webp',1920,1080),sha256:'008a908e96d7a59f0b13f88638b95dc99a30c099f49f18be635124b19b6b8d46'},
 'flock-refuge':{...asset('../assets/v10/refugio-do-bando.webp',1088,816),sha256:'c12525a833d66a66a9034deb34e1488e374d6aa80b8ed9ff1babd195a57ba7b5'},
 'refuge-foliage':{...asset('../assets/v10/refugio-folhagem.webp',512,256),sha256:'e2ee299ea4bb86952ed65975e0d24f96a2c3d2245628d535014a919de0b659f0'},
 feather:{...asset('../assets/v4/feather.webp',384,384),sha256:'c282415589599d1a1dbafa164b2cadf72118b3e580d4a5a284b5d57f8f9be2d9'},
 shield:{...asset('../assets/v4/shield.webp',384,384),sha256:'d44bef00c3e701f09c2d6a29f55a26e47c0933b5aba33f3c204e5bc5f00a1e67'},
 'tree-variants':{...grid('../assets/v9/tree-variants.webp',2,2,256,[128,8]),sha256:'5a6cfa694a65da6e5e262f86d840468b928de9219737415be7874059be3ad4b6'},
 'season-particles':{...grid('../assets/v10/season-particles.webp',2,2,128),sha256:'c0cffabe6671020f16977826601a8ef8dd25503e2b757891ecc9aeec09eff254'},
 'clay-breath':{...grid('../assets/v10/clay-breath.webp',4,1,128),sha256:'fc47fa21750ee9b10b63b5408b51081069bbf20e22045cbdb118c65a58e8504c'},
 'clearing-soil':{...grid('../assets/v10/clearing-soil.webp',2,2,256,[128,224]),sha256:'970f28aff24110b88b3a3b21da047259a266a145e5daad7d4d86a8790c3c912b'},
 'sapling-growth':{...grid('../assets/v10/sapling-growth.webp',4,1,128,[64,118]),sha256:'2fb10f46ef8093ee4d015728ebbc3875ab1a785383038d9b4bcc38a6031bc2d6'},
 ...Object.fromEntries(Object.entries(RUNTIME_ART).flatMap(([family,def])=>def.pages.map((page,index)=>{
  const frames=family==='foods' ? /** @type {any} */ (def.frames).flat().map(rect=>({rect,anchor:[rect[2]/2,rect[3]/2]}))
   : Object.values(def.frames).filter(frame=>frame.page===index).map(({rect,offset})=>({rect,offset}));
  return [`runtime-${family}-${index}`,{...asset(page.path,page.width,page.height,frames),sha256:page.sha256}];
 }))),
});

export const LEGACY_SNOW_ASSETS=Object.freeze({
 'trees-lower-overlay-04':{...asset(winterPath+'trees-lower-overlay-04.webp',1024,1024,framesOf(FOREST_ART.lower)),sha256:TREE_HASHES['trees-lower-overlay-04']},
 'trees-upper-overlay-04':{...asset(winterPath+'trees-upper-overlay-04.webp',1024,1024,framesOf(FOREST_ART.upper)),sha256:TREE_HASHES['trees-upper-overlay-04']},
});

const capAsset=(page,frames)=>({...asset(winterPath+'Precomposed/'+page.file,page.width,page.height,frames),sha256:page.sha256});
export const WINTER_PAGE_ASSETS=Object.freeze({});
export const WINTER_STAGE_ASSETS=Object.freeze(Object.fromEntries(WINTER_CAP_ART.stagePages.filter(Boolean).map(page=>[
 'winter-caps-stage-'+page.stage,capAsset(page,Object.values(WINTER_CAP_ART.stageFrames).flatMap(stages=>
  (stages[page.stage]??[]).filter(Boolean).map(rect=>({rect})))),
])));

export const ASSET_CATALOG=Object.freeze({
 ...BASE_ASSETS,...LEGACY_SNOW_ASSETS,...WINTER_STAGE_ASSETS,...ACTION_SHEET_DEFS,
 ...Object.fromEntries(Object.entries(SNAKE_SHEET_DEFS).map(([key,entry])=>['snake:'+key,entry])),
});
