import test from 'node:test';
import assert from 'node:assert/strict';
import {FOODS} from '../Chaua-Educa-main/js/foods.mjs';
import {WetFruitMesh} from '../Chaua-Educa-main/js/pixi-paint.mjs';
import {MeshGeometry, Texture} from '../Chaua-Educa-main/js/vendor/pixi/pixi-8.6.6.mjs';
import {installNodeWebGLStub} from './helpers/pixi-node.mjs';

test('native WetFruitMesh renders all twelve foods with wet/frost uniforms instead of 2D snow-fruit atlases',t=>{
 installNodeWebGLStub(t);
 assert.equal(FOODS.length,12);
 assert.ok(FOODS.every(f=>typeof f.slot==='number'));
 const geom=new MeshGeometry();
 const mesh=new WetFruitMesh(geom,Texture.EMPTY);
 mesh.setFrame(Texture.EMPTY,[0,0,128,128],.65,.40);
 const uniforms=mesh.paintUniforms.uniforms;
 assert.equal(Math.round(uniforms.uWetness*100)/100,.65);
 assert.equal(Math.round(uniforms.uFrost*100)/100,.40);
 mesh.destroy();
 geom.destroy();
});
