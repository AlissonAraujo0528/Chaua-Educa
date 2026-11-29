import test from 'node:test';
import assert from 'node:assert/strict';
import {SeasonalAtlasLayer,PixiTextureBank} from '../Chaua-Educa-main/js/pixi-layers.mjs';
import {journeySeason} from '../Chaua-Educa-main/js/seasons.mjs';
import {setWeatherMode} from '../Chaua-Educa-main/js/weather.mjs';
import {climateReferenceSeconds} from '../Chaua-Educa-main/js/climate-progress.mjs';
import {Container} from '../Chaua-Educa-main/js/vendor/pixi/pixi-8.6.6.mjs';
import {createMockGpu} from './helpers/pixi-node.mjs';

test('SeasonalAtlasLayer renders crossfade with persistent sprite pair and zero per-frame allocations',()=>{
 setWeatherMode('auto');
 try{
  const parent=new Container();
  const textures=new PixiTextureBank(createMockGpu());
  const layer=new SeasonalAtlasLayer(parent,textures);
  const atlas={naturalWidth:2048,naturalHeight:1024,width:2048,height:1024};
  const game={mode:'aventura',seed:694180000,elapsed:0};
  const transition=.2*climateReferenceSeconds(game.mode,game.seed);

  layer.draw(atlas,journeySeason(game),0,0,800,500);
  assert.equal(layer.container.visible,true);
  assert.equal(layer.layers[0].texture,layer.frames[0]);
  assert.equal(layer.layers[1].visible,false);
  const initialFrames=layer.frames;
  const initialChildren=layer.container.children.length;

  game.elapsed=transition+.01;
  const state=journeySeason(game);
  layer.draw(atlas,state,0,0,800,500);
  assert.equal(state.to,1);
  assert.equal(layer.layers[1].visible,state.mix>.002&&state.mix<.998);
  assert.equal(layer.frames,initialFrames,'seasonal switch reuses the 4 GPU frame textures');
  assert.equal(layer.container.children.length,initialChildren);

  layer.draw(atlas,state,0,0,900,500);
  assert.equal(layer.layers[0].width,900);
  assert.equal(layer.frames,initialFrames);
  textures.destroy();
 }finally{
  setWeatherMode('auto');
 }
});
