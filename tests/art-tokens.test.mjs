import test from 'node:test';
import assert from 'node:assert/strict';
import { ART_PALETTE, ART_DEPTH_RECESSION, ART_SPRITESHEET_SPEC } from '../Chaua-Educa-main/js/art-tokens.mjs';

function hexSaturation(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
}

test('Style Bible enforces clay stop-motion identity without 2D ink outlines', () => {
    assert.equal(ART_PALETTE.style, 'clay-stop-motion');
    assert.equal(ART_PALETTE.hasInkOutline, false);
    assert.equal(ART_SPRITESHEET_SPEC.style, 'clay-stop-motion');
    assert.equal(ART_SPRITESHEET_SPEC.hasInkOutline, false);
    assert.match(ART_PALETTE.shadow, /^#[0-9a-f]{6}$/);
});

test('background skies and haze stay lower-saturation than collectible glow', () => {
    const glowSat = hexSaturation(ART_PALETTE.collectibleGlow);
    for (const hex of [...Object.values(ART_PALETTE.sky), ...Object.values(ART_PALETTE.haze)]) {
        assert.ok(hexSaturation(hex) < glowSat * 0.5, `${hex} should remain softer than ${ART_PALETTE.collectibleGlow}`);
    }
});

test('depth recession keeps far and mid planes softer than floor plane', () => {
    assert.ok(ART_DEPTH_RECESSION.midDim < ART_DEPTH_RECESSION.floorDim);
    assert.ok(ART_DEPTH_RECESSION.farDim < ART_DEPTH_RECESSION.floorDim);
    assert.ok(ART_DEPTH_RECESSION.farHazeAlpha > ART_DEPTH_RECESSION.midHazeAlpha);
});

test('standardized spritesheet spec defines unified cell and breathing margin', () => {
    assert.equal(ART_SPRITESHEET_SPEC.masterCell, 512);
    assert.equal(ART_SPRITESHEET_SPEC.runtimeCell, 384);
    assert.ok(ART_SPRITESHEET_SPEC.masterMarginPx >= 24);
    assert.equal(ART_SPRITESHEET_SPEC.format, 'webp');
});
