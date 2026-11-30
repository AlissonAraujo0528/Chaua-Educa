import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeFrames} from '../Chaua-Educa-main/js/perf-probe.mjs';
import {SeasonalAtlasLayer, PixiTextureBank} from '../Chaua-Educa-main/js/pixi-layers.mjs';
import {Container} from '../Chaua-Educa-main/js/vendor/pixi/pixi-8.6.6.mjs';
import {createMockGpu} from './helpers/pixi-node.mjs';

test('real 1% low measures the mean frametime of the slowest 1%, not inverse p99',()=>{
 const data=[...Array(99).fill(16),116];
 const out=summarizeFrames(data);
 assert.equal(out.frames,100);
 assert.equal(out.frameP99Ms,16);
 assert.equal(out.onePercentLowFps,8.62);
 assert.equal(out.framesOver33Ms,1);
 assert.equal(out.framesOver50Ms,1);
 assert.ok(out.fps>50);
 const two=summarizeFrames([...Array(198).fill(16),100,200]);
 assert.equal(two.onePercentLowFps,6.67);
 assert.equal(summarizeFrames([]).onePercentLowFps,null);
});

test('seasonal atlas layer reuses persistent sprites across resize and crossfades cleanly',()=>{
 const parent=new Container();
 const textures=new PixiTextureBank(createMockGpu());
 const layer=new SeasonalAtlasLayer(parent,textures);
 const atlas={naturalWidth:1672,naturalHeight:941,width:1672,height:941};
 layer.draw(atlas,{from:0,to:1,mix:0},0,0,400,300);
 assert.equal(layer.container.visible,true);
 assert.equal(layer.layers[0].width,400);
 assert.equal(layer.layers[1].visible,false);
 const initialFrames=layer.frames;
 layer.draw(atlas,{from:0,to:1,mix:.5},0,0,550,300);
 assert.equal(layer.frames,initialFrames,'resize reuses existing sub-frame textures without reallocating');
 assert.equal(layer.layers[0].width,550);
 assert.equal(layer.layers[1].visible,true);
 assert.equal(layer.layers[1].alpha,.5);
 textures.destroy();
});
