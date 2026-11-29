import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Renderer} from '../Chaua-Educa-main/js/render.mjs';
import {SeasonalAtlasLayer,PixiTextureBank} from '../Chaua-Educa-main/js/pixi-layers.mjs';
import {Container} from '../Chaua-Educa-main/js/vendor/pixi/pixi-8.6.6.mjs';
import {createMockGpu} from './helpers/pixi-node.mjs';
const root=new URL('../Chaua-Educa-main/',import.meta.url);

test('local WOFF2 fonts preserve the verified full conversions and replace discarded TTFs',()=>{
 const defs={Baloo2:'a11bcd0a5d635f7a90ea8a192609c067cd232bd2ca9af0f1f4789512821dab13',Nunito:'fd0bff4bcc6e73295ec4f03d6ebcaecabff6292de6e04b31154e2d6fddab6b80'};
 let total=0;
 for(const [name,hash] of Object.entries(defs)){
  const bytes=readFileSync(new URL(`Fonts/${name}/${name}.woff2`,root));total+=bytes.length;
  assert.equal(bytes.toString('ascii',0,4),'wOF2');assert.equal(bytes.readUInt32BE(8),bytes.length);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
  assert.ok(existsSync(new URL(`Fonts/${name}/OFL.txt`,root)));
  assert.equal(existsSync(new URL(`Fonts/${name}/${name}.ttf`,root)),false);
 }
 assert.ok(total<300000);assert.equal(total,280912);
 for(const path of ['index.html','scss/style.scss','css/style.css'])assert.doesNotMatch(readFileSync(new URL(path,root),'utf8'),/\.ttf\b|font\/ttf|truetype/);
});
test('Renderer operates natively in WebGL atlas-direct mode with clean backdrop selection',()=>{
 const r=Object.create(Renderer.prototype);
 assert.equal(r.seasonalBackdropMode,'atlas-direct');
 assert.equal(r.wetFruitMode,'shader');
 r.selectBackdrop('seasonal');
 assert.equal(r.backdropKind,'seasonal');
 r.selectBackdrop('forest');
 assert.equal(r.backdropKind,'forest');
});
test('SeasonalAtlasLayer caches 4 frame views once and updates transforms cleanly across resize',()=>{
 const parent=new Container();
 const textures=new PixiTextureBank(createMockGpu());
 const layer=new SeasonalAtlasLayer(parent,textures);
 const atlas={naturalWidth:1672,naturalHeight:941,width:1672,height:941};
 layer.draw(atlas,{from:0,to:1,mix:0},0,0,960,640);
 const cached=layer.frames;
 assert.equal(cached.length,4);
 layer.draw(atlas,{from:0,to:1,mix:0},0,0,844,390);
 assert.equal(layer.frames,cached,'resize preserves atlas textures without rebuilding');
 assert.equal(layer.layers[0].width,844);
 assert.equal(layer.layers[0].height,390);
 textures.destroy();
});
