// Single source of truth for Chauá Educa 3.0 Visual Style Bible tokens.
// Identity: 3D clay / plasticine stop-motion (no 2D ink outlines).
// Consumed by PixiJS backdrop/lighting and verified by tests/art-tokens.test.mjs.

export const ART_PALETTE = Object.freeze({
    style: 'clay-stop-motion',
    hasInkOutline: false,
    shadow: '#224136',
    actorRim: '#fff6d6',
    collectibleGlow: '#f4d35e',
    sky: Object.freeze({
        spring: '#dfecd2',
        summer: '#e6e8c8',
        autumn: '#e9ddc2',
        winter: '#d3e1e0',
        refuge: '#efe1bc'
    }),
    haze: Object.freeze({
        spring: '#d7e7cc',
        summer: '#e3e4c3',
        autumn: '#e4d4b7',
        winter: '#c8d8dc',
        refuge: '#edd8b0'
    }),
    stageTint: Object.freeze(['#bdcf8c', '#e4c16b', '#507b63', '#92bf74']),
    stageSky: Object.freeze(['#dfecd2', '#e6e8c8', '#e9ddc2', '#efe1bc'])
});

export const ART_DEPTH_RECESSION = Object.freeze({
    farDim: 0.90,
    midDim: 0.86,
    floorDim: 0.98,
    farHazeAlpha: 0.42,
    midHazeAlpha: 0.24,
    stormHazeAlpha: 0.32
});

export const ART_SPRITESHEET_SPEC = Object.freeze({
    style: 'clay-stop-motion',
    hasInkOutline: false,
    masterCell: 512,
    runtimeCell: 384,
    masterMarginPx: 24,
    runtimeMarginPx: 18,
    format: 'webp',
    quality: 82
});
