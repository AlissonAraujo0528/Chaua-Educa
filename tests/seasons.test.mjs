import test from 'node:test';
import assert from 'node:assert/strict';
import {journeySeason,drawSeasonParticles} from '../Chaua-Educa-main/js/seasons.mjs';
import {getWeatherMode,setWeatherMode} from '../Chaua-Educa-main/js/weather.mjs';
import {journeyLength} from '../Chaua-Educa-main/js/journey.mjs';
import {climateReferenceSeconds} from '../Chaua-Educa-main/js/climate-progress.mjs';
import {SeasonalAtlasLayer,PixiTextureBank} from '../Chaua-Educa-main/js/pixi-layers.mjs';
import {Container} from '../Chaua-Educa-main/js/vendor/pixi/pixi-8.6.6.mjs';
import {createMockGpu,createPixiSink} from './helpers/pixi-node.mjs';

test('Pixi SeasonalAtlasLayer blends spring into summer smoothly without extra layers',()=>{
 const old=getWeatherMode();
 setWeatherMode('auto');
 try{
  const parent=new Container();
  const textures=new PixiTextureBank(createMockGpu());
  const layer=new SeasonalAtlasLayer(parent,textures);
  const atlas={naturalWidth:1672,naturalHeight:941,width:1672,height:941};
  const game={elapsed:climateReferenceSeconds('aventura',104)*.24,distance:journeyLength('aventura')*.5,mode:'aventura',seed:104};
  const state=journeySeason(game);
  layer.draw(atlas,state,0,0,1000,600);
  assert.equal(layer.container.children.length,2);
  assert.equal(layer.layers[0].texture,layer.frames[state.from]);
  assert.equal(layer.layers[1].visible,true);
  assert.equal(layer.layers[1].texture,layer.frames[state.to]);
  assert.equal(layer.layers[1].alpha,state.mix);
  textures.destroy();
 }finally{setWeatherMode(old);}
});

test('particles respect spring vs autumn vs winter and reduced motion in Pixi emitter',()=>{
 const old=getWeatherMode();
 setWeatherMode('auto');
 try{
  const atlas={naturalWidth:512,naturalHeight:512};
  const springSink=createPixiSink();
  drawSeasonParticles(springSink,atlas,960,640,3,{mode:'aventura',seed:104,elapsed:10},false,false,0);
  assert.ok(springSink.seasonSprites.length>0);

  const winterSink=createPixiSink();
  drawSeasonParticles(winterSink,atlas,960,640,3,{mode:'aventura',seed:104,elapsed:climateReferenceSeconds('aventura',104)*.85},false,false,0);
  assert.ok(winterSink.snowFlakes.length>0);
  assert.equal(winterSink.seasonSprites.length,0);

  const reducedSink=createPixiSink();
  drawSeasonParticles(reducedSink,atlas,960,640,3,{mode:'aventura',seed:104,elapsed:10},true,false,0);
  assert.equal(reducedSink.seasonSprites.length,0);
  assert.equal(reducedSink.snowFlakes.length,0);
 }finally{setWeatherMode(old);}
});
