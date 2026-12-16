export class Matrix {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
  constructor(a?: number, b?: number, c?: number, d?: number, tx?: number, ty?: number);
  set(a: number, b: number, c: number, d: number, tx: number, ty: number): this;
  identity(): this;
  scale(x: number, y: number): this;
  rotate(angle: number): this;
  translate(x: number, y: number): this;
  clone(): Matrix;
}

export class Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
  constructor(x?: number, y?: number, width?: number, height?: number);
}

export class Color {
  constructor(value?: any);
  setValue(value: any): this;
  toNumber(): number;
  toArray(): number[];
  alpha: number;
}

export class TextureSource {
  constructor(options?: any);
  resource: any;
  width: number;
  height: number;
  pixelWidth: number;
  pixelHeight: number;
  scaleMode: string;
  uploadMethodId?: string;
  style?: { addressMode?: string; update?: () => void };
  destroyed: boolean;
  update(): void;
  destroy(destroySource?: boolean): void;
}

export class ImageSource extends TextureSource {}
export class BufferImageSource extends TextureSource {}

export class Texture {
  static WHITE: Texture;
  static EMPTY: Texture;
  source: TextureSource;
  frame: Rectangle;
  width: number;
  height: number;
  destroyed: boolean;
  constructor(options?: any);
  destroy(destroySource?: boolean): void;
}

export class RenderTexture extends Texture {
  static create(options?: any): RenderTexture;
}

export class Container {
  children: Container[];
  parent: Container | null;
  position: { x: number; y: number; set(x: number, y?: number): void };
  scale: { x: number; y: number; set(x: number, y?: number): void };
  pivot: { x: number; y: number; set(x: number, y?: number): void };
  skew: { x: number; y: number; set(x: number, y?: number): void };
  x: number;
  y: number;
  rotation: number;
  alpha: number;
  visible: boolean;
  mask: any;
  blendMode: string;
  tint: number;
  filters: any;
  zIndex: number;
  cullable: boolean;
  constructor(options?: any);
  addChild(...children: any[]): any;
  removeChild(...children: any[]): any;
  removeChildren(beginIndex?: number, endIndex?: number): any[];
  setSize(width: number, height?: number): void;
  getLocalBounds(): any;
  destroy(options?: any): void;
}

export class Sprite extends Container {
  texture: Texture;
  anchor: { x: number; y: number; set(x: number, y?: number): void };
  width: number;
  height: number;
  constructor(options?: Texture | any);
}

export class TilingSprite extends Container {
  texture: Texture;
  tilePosition: { x: number; y: number; set(x: number, y?: number): void };
  tileScale: { x: number; y: number; set(x: number, y?: number): void };
  width: number;
  height: number;
  clampMargin: number;
  constructor(options?: any);
}

export class GraphicsPath {
  shapePath: { shapePrimitives: Array<{ shape: any }> };
  moveTo(x: number, y: number): this;
  lineTo(x: number, y: number): this;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, anticlockwise?: boolean): this;
  rect(x: number, y: number, w: number, h: number): this;
  closePath(): this;
}

export class Graphics extends Container {
  constructor(options?: any);
  clear(): this;
  beginPath(): this;
  closePath(): this;
  moveTo(x: number, y: number): this;
  lineTo(x: number, y: number): this;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): this;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): this;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, anticlockwise?: boolean): this;
  rect(x: number, y: number, w: number, h: number): this;
  roundRect(x: number, y: number, w: number, h: number, radius: number): this;
  circle(x: number, y: number, radius: number): this;
  ellipse(x: number, y: number, rx: number, ry: number): this;
  poly(points: any[], close?: boolean): this;
  path(path: GraphicsPath): this;
  fill(style?: any): this;
  stroke(style?: any): this;
  save(): this;
  restore(): this;
  translateTransform(x: number, y: number): this;
  rotateTransform(rotation: number): this;
  scaleTransform(x: number, y?: number): this;
  setMatrix(matrix: Matrix): this;
  [key: string]: any;
}

export class BitmapText extends Container {
  text: string;
  style: any;
  anchor: { x: number; y: number; set(x: number, y?: number): void };
  constructor(options?: any);
}

export class AbstractBitmapFont {
  fontFamily: string;
  baseMeasurementFontSize: number;
  baseRenderedFontSize: number;
  lineHeight: number;
  fontMetrics: any;
  baseLineOffset: number;
  applyFillAsTint: boolean;
  pages: any[];
  chars: Record<string, any>;
  constructor(options?: any);
  destroy(destroyTextures?: boolean): void;
}
export const BitmapFont: any;
export const Cache: { has(key: string): boolean; get(key: string): any; set(key: string, value: any): void; remove(key: string): void };
export function isWebGLSupported(): boolean;

export class Particle {
  texture: Texture;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
  tint: number;
  anchorX: number;
  anchorY: number;
  constructor(options?: any);
}

export class ParticleContainer extends Container {
  particleChildren: Particle[];
  texture: Texture;
  constructor(options?: any);
  addParticle(...particles: Particle[]): void;
  removeParticle(...particles: Particle[]): void;
  update(): void;
}

export class UniformGroup {
  uniforms: Record<string, any>;
  constructor(uniforms: any);
}

export class GlProgram {
  static from(options: { vertex: string; fragment: string; name?: string }): GlProgram;
}

export class Shader {
  resources: Record<string, any>;
  constructor(options?: any);
  addResource?(name: string, group: number, binding: number): void;
}

export class MeshGeometry {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  constructor(options?: any);
  destroy(): void;
}

export class Mesh extends Container {
  geometry: MeshGeometry;
  shader: Shader;
  texture: Texture;
  constructor(options?: any);
}

export class WebGLRenderer {
  gl: WebGLRenderingContext | WebGL2RenderingContext | null;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  resolution: number;
  texture: { bind(target: any): void };
  extract: { pixels(target: any): { pixels: Uint8Array } };
  init(options?: any): Promise<void>;
  resize(width: number, height: number, resolution?: number): void;
  render(options: any): void;
  destroy(removeView?: boolean): void;
  [key: string]: any;
}

export function unpremultiplyAlpha(pixels: Uint8Array | Uint8ClampedArray): void;
