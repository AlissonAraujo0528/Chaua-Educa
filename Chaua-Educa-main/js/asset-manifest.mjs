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
 idle:'44a74d5e8ce1f6b7bc60b0d52893673814496e46568e91d29cb047d41f23d64d',
 attack:'1ee0f7c280fae6dc8f26e4c9a2e18c95ef0dccd9637396683b4cc037f4b307e7',
 stunned:'024e0ce91ad63a382f981cfc7c4762fda1c022763ee59eca864033646f71b4cb',
 high:'eedd02a382add6081e6aa5dd8c56bbf9689363c05d90e5b6e248a409eb445cb9',
 sweep:'20c3673cacf2f8b80a34393b077cd9782d2358dc27243c5b751862278216ea92',
});

export const ACTION_SHEET_DEFS=Object.freeze({
 'parrot-flight':{...grid('../public/parrot/fly/flight.webp',4,2,256),
  sha256:'c6fda115d7654bb4aefb6a7b6187b803ab06ba41e28de765fa3ce97c4209acb3'},
 'parrot-bite':{...grid('../public/parrot/animations/bite.webp',2,1,256),
  sha256:'0ad83d7ea10b16db1dbaeb216c86263e27b3957a184ff24ee0827ccfd51e05c4'},
 'parrot-impact':{...grid('../public/parrot/animations/impact.webp',3,2,256),
  sha256:'45760288501817b9aa90c5304b4008b7371027868165c2fc87ec1312fdc38a24'},
 'hawk-flight':{...grid('../public/hawk/fly/flight.webp',4,2,320),
  sha256:'e2c78a5416072ef2938e671493fcfa448a5a03a4c871cf13f9ba3b453b2c36a5'},
 'hawk-strike':{...grid('../public/hawk/animations/strike.webp',2,2,320),
  sha256:'dac954e70952c91f86b348b6fe33f291f72c688f8fce91064370706afd4b6e4d'},
 'hawk-stunned':{...grid('../public/hawk/animations/stunned.webp',3,2,320),
  sha256:'fd00205d47a16b0491f99d04d7239eabe47f65666d7dc51ac53e95563de5bf86'},
});
export const SNAKE_A2_GRID=Object.freeze({columns:4,rows:2,cell:384,anchorX:192,anchorY:352});
export const SNAKE_SHEET_DEFS=Object.freeze(Object.fromEntries(Object.entries({
 idle:'base/idle',attack:'attack/attack',stunned:'reactions/stunned',high:'attack/high',sweep:'attack/sweep',
}).map(([key,path])=>[key,{...grid('../public/snake/'+path+'.webp',SNAKE_A2_GRID.columns,SNAKE_A2_GRID.rows,SNAKE_A2_GRID.cell,[SNAKE_A2_GRID.anchorX,SNAKE_A2_GRID.anchorY]),sha256:SNAKE_HASHES[key]}])));

const PARALLAX_HASHES=Object.freeze({
 'spring-far':'c5a77d6b656680e7a9128fbd850416f6c0091a9bbf2abf070b9d5049feefe862',
 'spring-mid':'5d7d8946b6d8174270e308fc8ca1aa4c16b3d27162c06fed7db624291040d48b',
 'spring-floor':'eb4febeb6dbf583a8b6b6810a9790e2630932c258f109fd4b03963966007cf37',
 'summer-far':'d9765fea2bea8b87ce2b34d0d91e455389302d6b3611ddc996678e3da0f63301',
 'summer-mid':'a3aa4c86fb9c9f980a9f709e523ddd931f0fac08ee4c5d0ceaf5d367e84ef039',
 'summer-floor':'156cb3b4aa07868fc46ab1f113f2c42807aa4f48061bc24af7932df741a0624c',
 'autumn-far':'7f11697d0e4c9730fa8e3716f5060e218170a4a9ee21e87ff299f4a0b48465a3',
 'autumn-mid':'d630a81fb18e4253122cfdcd827c313898e851781dd31021ce85af837257f27e',
 'autumn-floor':'35fc38f7f01f74ceed800d4d1ee6542f05bc511a78b698dcb41720cf8855500c',
 'winter-far':'738620dfeeec18df21c5d1bc78d420d19934c53fb672618f8137b92466cee91c',
 'winter-mid':'9e025c7724d3feab0dd7768e869996f88674207dd27902abd293125d3a9a1ec2',
 'winter-floor':'f6375837775c8276625f2315f5eee4c0ff7fc2967b5246d30ba124dab442052d',
});
const PARALLAX_LAYERS=Object.freeze([['far',1024,576],['mid',1024,384],['floor',1024,192]]);
export const PARALLAX_SEASONS=Object.freeze(['spring','summer','autumn','winter']);

const TREE_HASHES=Object.freeze({
 'trees-lower':'74300676631d9e2111ad70b8777d779e79eadc44993182eb96ad7e6bc04aedd9',
 'trees-upper':'2215e1eec1bd3e1bd09a1554dd1da92c28cbf12e3e37767456582d461e39dc3d',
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
 'flock-refuge':{...asset('../assets/v10/refugio-do-bando.webp',1088,816),sha256:'32dfb4bae6f12c26f5c5d128985e76f721a72c878502dac9b3a7caca051f9abb'},
 'refuge-foliage':{...asset('../assets/v10/refugio-folhagem.webp',512,256),sha256:'e2ee299ea4bb86952ed65975e0d24f96a2c3d2245628d535014a919de0b659f0'},
 feather:{...asset('../assets/v4/feather.webp',384,384),sha256:'4aba2165a8fb77b8e0a5b820b482264925386ab92e6c6d18059f6707da69cadd'},
 shield:{...asset('../assets/v4/shield.webp',384,384),sha256:'d40da94814d9c26aba6c147b39853dabe8ac31d983a782e46e1d199c174e5590'},
 'tree-variants':{...grid('../assets/v9/tree-variants.webp',2,2,256,[128,8]),sha256:'2b207f0bf043c2c2062baf6188b3817e09daefdb8475f8d970dbdcca99951b72'},
 'season-particles':{...grid('../assets/v10/season-particles.webp',2,2,128),sha256:'f4c9fc4127fccd4e05a47389b8a4064fe420094c9febb1bffa2ce8339a5ea547'},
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
