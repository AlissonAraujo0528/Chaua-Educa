// Native PixiJS v8 WebGL bootstrap and lifecycle wrapper for Home and Gameplay scenes.
import {AbstractBitmapFont, Cache, Rectangle, Texture, ImageSource, TextureSource, WebGLRenderer, isWebGLSupported} from './vendor/pixi/pixi-8.6.6.mjs';
import {GLYPHS, GLYPH_URL} from './pixi-glyphs.mjs';
import {loadImage} from './image-loader.mjs';
import {PixiStage} from './pixi-stage.mjs';

let glyphAtlas;
let activeRendererCount = 0;
function clearBitmapFontCache(){
 for(const key of ['ChauaNunito-bitmap','ChauaNunitoOutline-bitmap']){
  if(!Cache.has(key))continue;
  const font=Cache.get(key);
  Cache.remove(key);
  font?.destroy?.();
 }
}
function registerBitmapFonts(atlasBitmap){
 if(Cache.has('ChauaNunito-bitmap')&&Cache.has('ChauaNunitoOutline-bitmap'))return;
 const options={resource:atlasBitmap,resolution:1,autoGenerateMipmaps:false,
  width:atlasBitmap.naturalWidth,height:atlasBitmap.naturalHeight};
 const source=atlasBitmap instanceof HTMLImageElement?new TextureSource(options):new ImageSource(options);
 if(atlasBitmap instanceof HTMLImageElement)source.uploadMethodId='image';
 const pageTexture=new Texture({source});
 for(const [fontName,yShift] of /** @type {Array<[string, number]>} */ ([['ChauaNunito',0],['ChauaNunitoOutline',80]])){
  if(Cache.has(`${fontName}-bitmap`))continue;
  const font=new AbstractBitmapFont();
  font.fontFamily=fontName;
  font.baseMeasurementFontSize=48;
  font.baseRenderedFontSize=48;
  font.lineHeight=48;
  font.fontMetrics={fontSize:48,ascent:43,descent:11};
  font.baseLineOffset=0;
  font.applyFillAsTint=true;
  font.pages=[{texture:pageTexture}];
  for(const [ch,[sx,sy,advance]] of Object.entries(GLYPHS)){
   font.chars[ch]={
    id:ch.codePointAt(0),
    xOffset:-8,
    yOffset:-53,
    xAdvance:advance,
    kerning:{},
    texture:ch===' '||ch==='\u00a0'?null:new Texture({source,frame:new Rectangle(sx,sy+yShift,80,80)})
   };
  }
  Cache.set(`${fontName}-bitmap`,font);
 }
}
async function loadGlyphAtlas(){
 if(glyphAtlas){registerBitmapFonts(glyphAtlas);return glyphAtlas;}
 glyphAtlas=await loadImage(GLYPH_URL.href,{errorMessage:'Não foi possível carregar a fonte do jogo'});
 registerBitmapFonts(glyphAtlas);
 return glyphAtlas;
}

function applyCustomBlendModes(gpu){
 const gl=gpu.gl;
 if(!gl)return;
 gpu.state.blendModesMap['source-atop']=[gl.DST_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE];
 gpu.state.blendModesMap['destination-in']=[gl.ZERO,gl.SRC_ALPHA];
}

export async function createPixiRenderer(original, {background = true, quality = 'high', onContextLost = null, onContextRestored = null} = {}){
 if(!isWebGLSupported())throw new Error('WebGL indisponível neste dispositivo. Ative a aceleração gráfica do navegador.');
 const canvas=original;
 await loadGlyphAtlas();
 const gpu=new WebGLRenderer();
 let stage;
  try {
   await gpu.init({canvas,width:original.width,height:original.height,antialias:quality!=='low',resolution:1,backgroundAlpha:background?1:0});
   applyCustomBlendModes(gpu);
   stage=new PixiStage(gpu);
   activeRendererCount++;
  } catch(error) {
   if(gpu.gl)gpu.destroy();
   throw error;
  }
 let contextLost=false;
 const handleLost=event=>{
  event.preventDefault();
  contextLost=true;
  onContextLost?.(event);
 };
 const handleRestored=event=>{
  contextLost=false;
  applyCustomBlendModes(gpu);
  clearBitmapFontCache();
  if(glyphAtlas)registerBitmapFonts(glyphAtlas);
  stage.onContextRestored();
  onContextRestored?.(event);
 };
 canvas.addEventListener('webglcontextlost',handleLost);
 canvas.addEventListener('webglcontextrestored',handleRestored);
 const ensureScreenSize=()=>{
  if(gpu.screen.width!==original.width||gpu.screen.height!==original.height)gpu.resize(original.width,original.height);
 };
 return {
  canvas,
  stage,
  gpu,
  get isContextLost(){return contextLost||!!gpu.gl?.isContextLost();},
  warmup(){stage.warmup();},
  warmWinterStage(page){return stage.warmWinterStage(page);},
  resize(width,height){
   if(gpu.screen.width!==width||gpu.screen.height!==height)gpu.resize(width,height);
  },
  sceneGraphReport(){return stage.sceneGraphReport();},
  drawHome(width,height,dpr,time,reduced,options){
   if(contextLost||gpu.gl?.isContextLost())return false;
   ensureScreenSize();
   stage.renderHome(width,height,dpr,time,reduced,options);
   return true;
  },
  drawGame(gameState,width,height,dpr,reduced,visualTime,options){
   if(contextLost||gpu.gl?.isContextLost())return false;
   ensureScreenSize();
   stage.renderGame(gameState,width,height,dpr,reduced,visualTime,options);
   return true;
  },
  renderPortrait(targetCanvas,props){
   if(contextLost||gpu.gl?.isContextLost())return false;
   return stage.renderPortrait(targetCanvas,props);
  },
  dispose(){
   canvas.removeEventListener('webglcontextlost',handleLost);
   canvas.removeEventListener('webglcontextrestored',handleRestored);
   stage.dispose();
   gpu.destroy();
   activeRendererCount=Math.max(0,activeRendererCount-1);
   if(activeRendererCount===0)clearBitmapFontCache();
  }
 };
}
