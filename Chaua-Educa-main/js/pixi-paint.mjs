import {BufferImageSource, GlProgram, Mesh, Shader, UniformGroup, Color, GraphicsPath, Texture} from './vendor/pixi/pixi-8.6.6.mjs';

const GRADIENT_STYLES = new WeakMap();
const GRADIENT_SIZE = 128;
const GRADIENT_FINALIZER = typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry(entry => {
        if (!entry.destroyed) {
            entry.destroyed = true;
            entry.texture.destroy(true);
        }
    })
    : null;

function disposeGradientEntry(entry) {
    if (!entry || entry.destroyed) return;
    entry.destroyed = true;
    GRADIENT_FINALIZER?.unregister(entry);
    entry.texture.destroy(true);
}

export function parseGradientStops(stops) {
    return stops
        .map(([offset, color]) => [offset, new Color(color).toArray()])
        .sort((a, b) => a[0] - b[0]);
}

export function sampleGradientStops(stops, t, output, index) {
    if (!stops.length) return;
    const upper = stops.findIndex(([offset]) => offset >= t);
    const [lowOffset, low] = stops[Math.max(0, upper === -1 ? stops.length - 1 : upper - 1)];
    const [highOffset, high] = stops[upper === -1 ? stops.length - 1 : upper];
    const mix = highOffset === lowOffset ? 0 : (t - lowOffset) / (highOffset - lowOffset);
    const alpha = low[3] + (high[3] - low[3]) * mix;
    for (let i = 0; i < 3; i++) output[index + i] = Math.round(255 * alpha * (low[i] + (high[i] - low[i]) * mix));
    output[index + 3] = Math.round(255 * alpha);
}

export function createLinearGradientTexture(rawStops, length = GRADIENT_SIZE, vertical = true) {
    const stops = parseGradientStops(rawStops);
    const resource = new Uint8Array(length * 4);
    for (let i = 0; i < length; i++) sampleGradientStops(stops, i / (length - 1), resource, i * 4);
    const width = vertical ? 1 : length;
    const height = vertical ? length : 1;
    const source = new BufferImageSource({
        resource, width, height, format: 'rgba8unorm',
        alphaMode: 'premultiplied-alpha', addressModeV: 'clamp-to-edge', addressModeU: 'clamp-to-edge'
    });
    return new Texture({ source });
}

export function createRadialGradientTexture(rawStops, size = GRADIENT_SIZE, innerRatio = 0) {
    const stops = parseGradientStops(rawStops);
    const resource = new Uint8Array(size * size * 4);
    const half = (size - 1) * 0.5;
    const span = Math.max(1e-6, 1 - innerRatio);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const dx = (x - half) / half, dy = (y - half) / half;
        const r = Math.hypot(dx, dy);
        const t = Math.max(0, Math.min(1, (r - innerRatio) / span));
        sampleGradientStops(stops, t, resource, (y * size + x) * 4);
    }
    const source = new BufferImageSource({
        resource, width: size, height: size, format: 'rgba8unorm',
        alphaMode: 'premultiplied-alpha', addressModeV: 'clamp-to-edge', addressModeU: 'clamp-to-edge'
    });
    return new Texture({ source });
}

// Traces the tessellated contour, preserving dash phase through every segment.
export function dashPath(source, pattern) {
    const target = new GraphicsPath();
    for (const {shape} of source.shapePath.shapePrimitives) {
        const points = shape.points;
        if (!points?.length) continue;
        const count = points.length + (shape.closePath ? 2 : 0);
        let index = 0, remaining = pattern[0], x = points[0], y = points[1];
        target.moveTo(x, y);
        for (let i = 2; i < count; i += 2) {
            const endX = points[i % points.length], endY = points[(i + 1) % points.length];
            const length = Math.hypot(endX - x, endY - y);
            let walked = 0;
            while (walked < length) {
                const amount = Math.min(remaining, length - walked);
                walked += amount;
                const fraction = walked / length;
                const nx = x + (endX - x) * fraction, ny = y + (endY - y) * fraction;
                if (index % 2 === 0) target.lineTo(nx, ny);
                else target.moveTo(nx, ny);
                remaining -= amount;
                if (remaining < 1e-8) {
                    index = (index + 1) % pattern.length;
                    remaining = pattern[index];
                }
            }
            x = endX; y = endY;
        }
    }
    return target;
}

// Fruit frames share one atlas. The ellipse is evaluated in frame-local
// coordinates so it keeps its size and angle as the animation changes.
export class WetFruitMesh extends Mesh {
    constructor(geometry, texture) {
        const uniforms = new UniformGroup({
            uFruitRect: {value:new Float32Array(4),type:'vec4<f32>'},
            uWetness: {value:0,type:'f32'},
            uFrost: {value:0,type:'f32'},
        });
        const shader = new Shader({
            glProgram:GlProgram.from({
                name:'wet-fruit',
                vertex:`attribute vec2 aPosition;
                    attribute vec2 aUV;
                    uniform mat3 uProjectionMatrix;
                    uniform mat3 uWorldTransformMatrix;
                    uniform mat3 uTransformMatrix;
                    varying vec2 vFruitUV;
                    varying float vEdgeWidth;
                    void main() {
                        vFruitUV = aUV;
                        float pixelSize = min(length(uTransformMatrix[0].xy), length(uTransformMatrix[1].xy));
                        vEdgeWidth = 128.0 / (10.0 * max(pixelSize, 1.0));
                        vec3 position = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0);
                        gl_Position = vec4(position.xy, 0.0, 1.0);
                    }`,
                fragment:`precision mediump float;
                    varying vec2 vFruitUV;
                    varying float vEdgeWidth;
                    uniform sampler2D uAtlas;
                    uniform vec4 uFruitRect;
                    uniform float uWetness;
                    uniform float uFrost;
                    uniform vec4 uWorldColorAlpha;
                    uniform vec4 uColor;
                    void main() {
                        vec4 fruit = texture2D(uAtlas, uFruitRect.xy + vFruitUV * uFruitRect.zw);
                        vec2 localPos = vFruitUV * 128.0;
                        vec3 rgb = fruit.rgb;
                        if (uFrost > 0.0) {
                            vec3 iceWash = vec3(172.0, 217.0, 242.0) / 255.0 * fruit.a;
                            rgb = mix(rgb, iceWash, 0.29 * uFrost);
                            vec2 frostDelta = localPos - vec2(88.32, 46.08);
                            vec2 frostRot = mat2(0.9523336, 0.3050586, -0.3050586, 0.9523336) * frostDelta;
                            float frostEdge = length(frostRot / vec2(17.92, 37.12)) - 1.0;
                            float frostSheen = (1.0 - smoothstep(-vEdgeWidth * 0.5, vEdgeWidth * 0.5, frostEdge)) * 0.18 * uFrost;
                            vec3 frostGlow = vec3(245.0, 252.0, 255.0) / 255.0 * fruit.a;
                            rgb = mix(rgb, frostGlow, frostSheen);
                        }
                        if (uWetness > 0.0) {
                            vec2 delta = localPos - vec2(82.0, 48.0);
                            vec2 rotated = mat2(0.9393727, -0.3428978, 0.3428978, 0.9393727) * delta;
                            float edge = length(rotated / vec2(5.0, 12.0)) - 1.0;
                            float highlight = (1.0 - smoothstep(-vEdgeWidth, vEdgeWidth, edge)) * uWetness * 0.32;
                            // The atlas is premultiplied. Tint only its existing coverage.
                            vec3 shine = vec3(210.0, 236.0, 245.0) / 255.0 * fruit.a;
                            rgb = mix(rgb, shine, highlight);
                        }
                        gl_FragColor = vec4(rgb, fruit.a) * uWorldColorAlpha * uColor;
                    }`,
            }),
            resources:{uAtlas:texture.source,wetFruitUniforms:uniforms},
        });
        shader.addResource('globalUniforms',100,0);
        shader.addResource('localUniforms',101,0);
        super({geometry,shader,texture});
        this.paintUniforms = uniforms;
    }

    setFrame(texture, [x,y,width,height], wetness, frost = 0) {
        this.texture = texture;
        this.shader.resources.uAtlas = texture.source;
        const uniforms = this.paintUniforms.uniforms;
        uniforms.uFruitRect[0]=x/texture.source.width;
        uniforms.uFruitRect[1]=y/texture.source.height;
        uniforms.uFruitRect[2]=width/texture.source.width;
        uniforms.uFruitRect[3]=height/texture.source.height;
        uniforms.uWetness=wetness;
        uniforms.uFrost=frost;
        this.paintUniforms.update();
    }
}
