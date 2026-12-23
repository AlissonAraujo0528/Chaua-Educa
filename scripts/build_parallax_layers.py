#!/usr/bin/env python3
"""Build seamless multi-plane seasonal parallax WebP layers for Chauá Educa.

Processes the raw 2.5D Mata Atlântica diorama sources in art-source/parallax/raw/
into compact, horizontally tileable WebP layers in Chaua-Educa-main/assets/v10/parallax/
and verifies seam continuity, transparent upper skies, and size budgets.

Usage:
    python scripts/build_parallax_layers.py
    python scripts/build_parallax_layers.py --verify
    python scripts/build_parallax_layers.py --preview path/to/preview.png
"""
from __future__ import annotations

import argparse
from collections import deque
import json
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / 'art-source/parallax/raw'
OUT_DIR = ROOT / 'Chaua-Educa-main/assets/v10/parallax'
REF_SEASON_ATLAS = ROOT / 'Chaua-Educa-main/assets/v10/season-backgrounds.webp'

TARGET_W = 1024
SIZES = {
    'far': (TARGET_W, 576),
    'mid': (TARGET_W, 384),
    'floor': (TARGET_W, 192),
}
SEASONS = ('spring', 'summer', 'autumn', 'winter')


def _gaussian_1d_blur_x(arr: np.ndarray, radius: float) -> np.ndarray:
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32)


def _dilate_rgb_into_transparent(rgb: np.ndarray, opaque_mask: np.ndarray, passes: int = 5) -> np.ndarray:
    """Propagate edge RGB outward into transparent pixels to prevent color fringes on resize/blend."""
    out = rgb.copy()
    mask = opaque_mask.copy()
    h, w = mask.shape
    offsets = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (1, 1), (-1, 1), (1, -1))
    for _ in range(passes):
        accum = np.zeros((h, w, 3), dtype=np.float32)
        weight = np.zeros((h, w), dtype=np.float32)
        for dy, dx in offsets:
            shifted_m = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            shifted_rgb = np.roll(np.roll(out, dy, axis=0), dx, axis=1)
            accum += shifted_rgb * shifted_m[..., None]
            weight += shifted_m
        fill = (~mask) & (weight > 0)
        if not np.any(fill):
            break
        out[fill] = accum[fill] / weight[fill, None]
        mask[fill] = True
    return out


def extract_top_sky_alpha(rgb_u8: np.ndarray, mode: str) -> np.ndarray:
    """Extract clean foreground RGBA by flood-filling from top sky/backdrop plus crevice cleanup."""
    h, w, _ = rgb_u8.shape
    rgb = rgb_u8.astype(np.float32)
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]

    if mode == 'cyan':
        # Bright sky cyan: blue & green substantially above red, high luminance.
        bg_sample = np.median(rgb[:8, :, :], axis=(0, 1))
        dist = np.linalg.norm(rgb - bg_sample[None, None, :], axis=2)
        sky_like = (b > r + 35) & (g > r + 20) & (dist < 62)
        soft_like = (b > r + 24) & (g > r + 14) & (dist < 85)
    elif mode == 'white':
        # Studio white above floor shrubs. Protect interior pale petals via strict top flood.
        sky_like = (r > 234) & (g > 234) & (b > 234) & (np.max(rgb, axis=2) - np.min(rgb, axis=2) < 20)
        soft_like = (r > 214) & (g > 214) & (b > 214) & (np.max(rgb, axis=2) - np.min(rgb, axis=2) < 28)
    elif mode == 'magenta':
        # Pure chroma magenta (#FF00FF): high red & blue, very low green.
        sky_like = (r > 155) & (b > 155) & (g < 105) & ((np.minimum(r, b) - g) > 45)
        soft_like = (r > 130) & (b > 130) & (g < 130) & ((np.minimum(r, b) - g) > 22)
    else:
        raise ValueError(f'Unknown sky mode: {mode}')

    # Fast 4-neighbor flood-fill starting from entire top edge (plus left/right upper margin).
    visited = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        if sky_like[0, x] or soft_like[0, x]:
            visited[0, x] = True
            queue.append((0, x))
    for y in range(1, min(h // 3, h)):
        for x in (0, w - 1):
            if not visited[y, x] and sky_like[y, x]:
                visited[y, x] = True
                queue.append((y, x))

    while queue:
        cy, cx = queue.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and sky_like[ny, nx]:
                visited[ny, nx] = True
                queue.append((ny, nx))

    # Also knock out isolated bright cyan/magenta sky pockets locked between upper treetops.
    if mode in ('cyan', 'magenta'):
        row_profile = np.argmax(~visited, axis=0)
        max_canopy_top = int(np.percentile(row_profile, 85)) + 90
        pocket_band = np.arange(h)[:, None] < min(h, max_canopy_top)
        pockets = pocket_band & sky_like & (~visited)
        visited |= pockets

    # Compute smooth subpixel alpha around silhouette boundary + despill.
    alpha = np.where(visited, 0.0, 255.0).astype(np.float32)

    # Soften pixels immediately bordering bg matching soft_like
    border = (~visited) & soft_like
    if mode == 'magenta':
        # Neutralize magenta & pale lavender spill inside winter frost boundaries cleanly
        edge_zone = visited.copy()
        for _ in range(3):
            shifted_v = (
                np.roll(edge_zone, 1, axis=0) | np.roll(edge_zone, -1, axis=0) |
                np.roll(edge_zone, 1, axis=1) | np.roll(edge_zone, -1, axis=1)
            )
            edge_zone |= shifted_v
        spill = (~visited) & ((edge_zone & (r > g + 4) & (b > g + 2)) | ((np.minimum(r, b) - g) > 10))
        alpha[border] = 0.0
        clean_rgb = rgb.copy()
        ice_luma = np.clip(0.50 * b + 0.50 * g + 16, 0, 255)
        clean_rgb[spill, 0] = np.minimum(r[spill], ice_luma[spill] * 0.84)
        clean_rgb[spill, 1] = np.maximum(g[spill], ice_luma[spill] * 0.94)
        clean_rgb[spill, 2] = np.maximum(b[spill], ice_luma[spill])
        rgb = clean_rgb
    elif mode == 'cyan':
        alpha[border] = np.clip((1.0 - (b[border] - r[border]) / 65.0) * 180.0, 0, 255)
        # Neutralize bright cyan sky fringe on top canopy leaf rims
        edge_zone = np.roll(visited, 1, axis=0) | np.roll(visited, -1, axis=0) | np.roll(visited, 1, axis=1) | np.roll(visited, -1, axis=1)
        cyan_rim = (~visited) & edge_zone & (b > r + 24) & (g > r + 14)
        rgb[cyan_rim, 2] = np.minimum(b[cyan_rim], g[cyan_rim] * 0.88)
        alpha[cyan_rim] = np.minimum(alpha[cyan_rim], 165.0)
    elif mode == 'white':
        luma = (r + g + b) / 3.0
        alpha[border] = np.clip((246.0 - luma[border]) * 6.0, 0, 255)

    # Anti-fringe RGB dilation from core opaque foliage outward across feather edges
    core = alpha > 215
    dilated_rgb = _dilate_rgb_into_transparent(rgb, core, passes=6)
    feather = (alpha > 0) & (~core)
    rgb[feather] = dilated_rgb[feather]
    rgb[alpha == 0] = dilated_rgb[alpha == 0]

    # Gentle 0.7px feather on alpha mask for anti-aliased silhouettes
    alpha_img = Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8), mode='L')
    alpha_soft = np.asarray(alpha_img.filter(ImageFilter.GaussianBlur(radius=0.65)), dtype=np.float32)
    # Never bring alpha > 0 inside definitely empty top rows
    alpha_soft[visited] = np.minimum(alpha_soft[visited], 18.0)
    alpha_soft[:10, :] = 0.0
    alpha_soft[alpha_soft < 10] = 0.0

    rgba = np.empty((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha_soft, 0, 255).astype(np.uint8)
    return rgba


def make_seamless_horizontal(arr: np.ndarray, seam_width_ratio: float = 0.24) -> np.ndarray:
    """Create a 100% continuous horizontal periodic texture without visible wrap seams."""
    h, w = arr.shape[:2]
    c = arr.shape[2]
    data = arr.astype(np.float32)
    blend_w = max(48, int(w * seam_width_ratio))

    # Equalize gentle horizontal brightness gradient across sky/fog bands before stitching.
    if c == 3:
        edge_l = np.mean(data[:, :24, :], axis=1, keepdims=True)
        edge_r = np.mean(data[:, -24:, :], axis=1, keepdims=True)
        diff = (edge_r - edge_l) * 0.5
        ramp = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :, None]
        data = np.clip(data - diff * ramp, 0, 255)

    ys = np.linspace(0.0, np.pi * 6.0, h, dtype=np.float32)[:, None]
    wobble = (np.sin(ys) * 0.08 + np.sin(ys * 2.3 + 0.8) * 0.05)

    tile_w = w - blend_w
    stitched = np.empty((h, tile_w, c), dtype=np.float32)
    stitched[:, blend_w:] = data[:, blend_w:tile_w]
    for i in range(blend_w):
        t = i / max(1, blend_w - 1)
        envelope = np.sin(np.pi * t)
        tt = np.clip(t + wobble[:, 0] * envelope, 0.0, 1.0)
        alpha_new = tt * tt * (3.0 - 2.0 * tt)
        if c == 4:
            a_end = data[:, tile_w + i, 3:4]
            a_beg = data[:, i, 3:4]
            w_end = (1.0 - alpha_new)[:, None] * a_end
            w_beg = alpha_new[:, None] * a_beg
            denom = w_end + w_beg
            stitched[:, i, :3] = np.where(
                denom > 1e-2,
                (data[:, tile_w + i, :3] * w_end + data[:, i, :3] * w_beg) / np.maximum(denom, 1e-2),
                data[:, i, :3] * alpha_new[:, None] + data[:, tile_w + i, :3] * (1.0 - alpha_new)[:, None],
            )
            stitched[:, i, 3] = (1.0 - alpha_new) * data[:, tile_w + i, 3] + alpha_new * data[:, i, 3]
        else:
            stitched[:, i] = (1.0 - alpha_new)[:, None] * data[:, tile_w + i] + alpha_new[:, None] * data[:, i]

    return np.clip(stitched, 0, 255).astype(np.uint8)


def strip_half_repeat_seam(rgba: np.ndarray) -> np.ndarray:
    """Extract the unique non-duplicated primary span from 2x-repeated raw floor tiles and wrap cleanly."""
    h, w, _ = rgba.shape
    # Avoid both the artificial center splice (~0.50) and mid-repeat duplication inside one tile.
    span = rgba[:, :int(w * 0.495)]
    return make_seamless_horizontal(span, seam_width_ratio=0.20)


def resize_periodic_x(arr: np.ndarray, target_size: tuple[int, int]) -> Image.Image:
    """Resize preserving exact horizontal wrap periodicity via 3x cyclic tiling."""
    tw, th = target_size
    tiled = np.concatenate([arr, arr, arr], axis=1)
    mode = 'RGBA' if arr.shape[2] == 4 else 'RGB'
    resized = Image.fromarray(tiled, mode).resize((tw * 3, th), Image.Resampling.LANCZOS)
    return resized.crop((tw, 0, tw * 2, th))


def crop_to_content_band(rgba: np.ndarray, target_size: tuple[int, int], pad_top_ratio: float = 0.08) -> Image.Image:
    """Crop transparent sky slack cleanly above alpha content and resize proportionally to target box."""
    alpha = rgba[:, :, 3]
    ys = np.where(np.any(alpha > 16, axis=1))[0]
    if len(ys):
        top_y = max(0, int(ys[0]) - int(rgba.shape[0] * pad_top_ratio))
    else:
        top_y = 0
    cropped = rgba[top_y:, :]
    img = resize_periodic_x(cropped, target_size)
    out = np.asarray(img, dtype=np.uint8).copy()
    # Zero any residual faint alpha in the top row for crisp clean border
    out[:2, :, 3] = 0
    return Image.fromarray(out, 'RGBA')


def derive_summer_mid(spring_mid_rgba: np.ndarray) -> np.ndarray:
    """Create sunlit emerald Verão canopy by shifting silhouette horizontally, mirroring, and converting pink/peach blossoms to rich vibrant foliage."""
    # Mirror and roll horizontally so zero treetops stay aligned between Spring & Summer
    flipped = np.ascontiguousarray(spring_mid_rgba[:, ::-1, :])
    rolled = np.roll(flipped, flipped.shape[1] // 3, axis=1).astype(np.float32)
    r, g, b, a = [rolled[:, :, k] for k in range(4)]

    # Identify Spring pink/magenta/peach blossom clusters cleanly:
    pink_mask = (a > 20) & ((r - g > 14) | ((r > 195) & (g > 155) & (b < 185) & ((r - b) > 35)))
    # Also boost pale pastel yellow/cream ipê blossoms into bright sunlit tropical lime
    blossom_mask = (a > 20) & ((pink_mask) | ((r > 175) & (g > 145) & (r > b + 45)))

    luma = 0.299 * r + 0.587 * g + 0.114 * b
    if np.any(blossom_mask):
        # Remap blossom luminance onto vibrant sunlit emerald-lime gradient
        lm = np.clip(luma[blossom_mask] / 255.0, 0.08, 1.0)
        r[blossom_mask] = np.clip(lm * 128.0 + 14.0, 0, 255)
        g[blossom_mask] = np.clip(lm * 218.0 + 28.0, 0, 255)
        b[blossom_mask] = np.clip(lm * 74.0 + 8.0, 0, 255)

    # Enrich tropical summer warmth/saturation slightly across green foliage (protect trunks)
    green_foliage = (a > 20) & (~blossom_mask) & (g >= r * 0.92)
    r[green_foliage] *= 0.88
    g[green_foliage] = np.minimum(255.0, g[green_foliage] * 1.09)
    b[green_foliage] *= 0.82

    rolled[:, :, 0] = r
    rolled[:, :, 1] = g
    rolled[:, :, 2] = b
    return make_seamless_horizontal(np.clip(rolled, 0, 255).astype(np.uint8), seam_width_ratio=0.18)


def craft_clean_autumn_mid(spring_mid_rgba: np.ndarray) -> np.ndarray:
    """Craft rich asymmetrical Outono canopy silhouettes using shifted clay geometry + Outono palette."""
    # Roll asymmetrically by 62% so tree silhouettes occupy fresh positions distinct from Spring/Summer/Winter.
    rolled = np.roll(spring_mid_rgba, int(spring_mid_rgba.shape[1] * 0.62), axis=1).astype(np.float32)
    r, g, b, a = [rolled[:, :, k] for k in range(4)]
    opaque = a > 15
    luma = np.clip((0.299 * r + 0.587 * g + 0.114 * b) / 255.0, 0.05, 1.0)

    # Identify blossoming ipê crowns (turned fiery red/russet-crimson) vs main canopy (amber/ochre/olive) vs trunks
    blossom = opaque & ((r - g > 14) | ((r > 175) & (g > 145) & (r > b + 42)))
    olive_deep = opaque & (~blossom) & (g > r + 14) & (b > r * 0.65)
    warm_amber = opaque & (~blossom) & (~olive_deep)

    # Remap strictly along warm Outono sunset palette matching autumn-mid.jpg & season-backgrounds.webp
    rolled[blossom, 0] = np.clip(luma[blossom] * 245 + 34, 0, 255)
    rolled[blossom, 1] = np.clip(luma[blossom] * 112 + 12, 0, 255)
    rolled[blossom, 2] = np.clip(luma[blossom] * 38 + 4, 0, 255)

    rolled[olive_deep, 0] = np.clip(luma[olive_deep] * 185 + 22, 0, 255)
    rolled[olive_deep, 1] = np.clip(luma[olive_deep] * 148 + 20, 0, 255)
    rolled[olive_deep, 2] = np.clip(luma[olive_deep] * 48 + 8, 0, 255)

    rolled[warm_amber, 0] = np.clip(luma[warm_amber] * 238 + 26, 0, 255)
    rolled[warm_amber, 1] = np.clip(luma[warm_amber] * 165 + 14, 0, 255)
    rolled[warm_amber, 2] = np.clip(luma[warm_amber] * 42 + 6, 0, 255)

    return make_seamless_horizontal(np.clip(rolled, 0, 255).astype(np.uint8), seam_width_ratio=0.20)


def derive_winter_mid(spring_mid_rgba: np.ndarray) -> np.ndarray:
    """Create snow-frosted glacier Inverno canopy from distinct offset canopy geometry."""
    # Roll horizontally by 37% so Winter silhouettes occupy different positions than Spring/Summer
    base = np.roll(spring_mid_rgba, int(spring_mid_rgba.shape[1] * 0.37), axis=1).astype(np.float32)
    r, g, b, a = [base[:, :, k] for k in range(4)]
    opaque = a > 15

    # Directional upward surface estimator: bright upper foliage crests receive icy snow frost
    luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
    upper_highlight = np.zeros_like(luma)
    upper_highlight[2:, :] = luma[2:, :] - luma[:-2, :]

    # Keep wood bark hints desaturated cold slate-brown, shift leaves to muted teal-slate + ice blue
    wood = opaque & (r > g + 8) & (r > b + 20) & (luma < 0.58)
    leaf = opaque & (~wood)

    base[wood, 0] = luma[wood] * 145 + 28
    base[wood, 1] = luma[wood] * 155 + 34
    base[wood, 2] = luma[wood] * 172 + 44

    base[leaf, 0] = np.clip(luma[leaf] * 180 + 48, 0, 255)
    base[leaf, 1] = np.clip(luma[leaf] * 212 + 56, 0, 255)
    base[leaf, 2] = np.clip(luma[leaf] * 238 + 68, 0, 255)

    # Top frost/snow-cap frosting on upper foliage crests & sunlit petals/crowns
    snow_mask = leaf & ((luma > 0.56) | ((upper_highlight < -0.04) & (luma > 0.42)))
    snow_amt = np.clip((luma - 0.52) * 2.1, 0.0, 1.0)
    snow_amt[~snow_mask] = 0.0
    base[:, :, 0] = base[:, :, 0] * (1 - snow_amt) + 226.0 * snow_amt
    base[:, :, 1] = base[:, :, 1] * (1 - snow_amt) + 240.0 * snow_amt
    base[:, :, 2] = base[:, :, 2] * (1 - snow_amt) + 252.0 * snow_amt

    return make_seamless_horizontal(np.clip(base, 0, 255).astype(np.uint8), seam_width_ratio=0.18)


def seam_delta_rms(path: Path) -> tuple[float, float, float]:
    im = Image.open(path).convert('RGBA')
    arr = np.asarray(im, dtype=np.float32)
    pm = arr[:, :, :3] * (arr[:, :, 3:4] / 255.0)
    seam = float(np.sqrt(np.mean((pm[:, 0] - pm[:, -1]) ** 2)))
    steps = [float(np.sqrt(np.mean((pm[:, k] - pm[:, k - 1]) ** 2))) for k in range(1, pm.shape[1])]
    return seam, float(np.percentile(steps, 95)), float(max(steps))


def build_all() -> dict[str, dict[str, object]]:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    report: dict[str, dict[str, object]] = {}

    # 1. FAR layers (all 4 natively generated)
    for season in SEASONS:
        raw = np.asarray(Image.open(RAW_DIR / f'{season}-far.jpg').convert('RGB'))
        seamless = make_seamless_horizontal(raw, seam_width_ratio=0.22)
        out_img = resize_periodic_x(seamless, SIZES['far'])
        out_path = OUT_DIR / f'{season}-far.webp'
        out_img.save(out_path, 'WEBP', lossless=False, quality=86, method=6)
        seam, p95_step, max_step = seam_delta_rms(out_path)
        report[f'{season}-far'] = {
            'size': SIZES['far'],
            'bytes': out_path.stat().st_size,
            'seamRms': round(seam, 2),
            'p95StepRms': round(p95_step, 2),
            'maxStepRms': round(max_step, 2),
        }

    # 2. MID layers
    spring_mid_raw = np.asarray(Image.open(RAW_DIR / 'spring-mid.jpg').convert('RGB'))
    spring_mid_rgba = make_seamless_horizontal(extract_top_sky_alpha(spring_mid_raw, 'cyan'), seam_width_ratio=0.20)
    spring_mid_cropped = crop_to_content_band(spring_mid_rgba, SIZES['mid'], pad_top_ratio=0.06)

    summer_mid_rgba = derive_summer_mid(spring_mid_rgba)
    autumn_mid_rgba = craft_clean_autumn_mid(spring_mid_rgba)
    winter_mid_rgba = derive_winter_mid(spring_mid_rgba)

    mid_images = {
        'spring': spring_mid_cropped,
        'summer': crop_to_content_band(summer_mid_rgba, SIZES['mid'], pad_top_ratio=0.06),
        'autumn': crop_to_content_band(autumn_mid_rgba, SIZES['mid'], pad_top_ratio=0.06),
        'winter': crop_to_content_band(winter_mid_rgba, SIZES['mid'], pad_top_ratio=0.06),
    }
    for season, img in mid_images.items():
        out_path = OUT_DIR / f'{season}-mid.webp'
        img.save(out_path, 'WEBP', lossless=False, quality=84, alpha_quality=90, method=6)
        seam, p95_step, max_step = seam_delta_rms(out_path)
        report[f'{season}-mid'] = {
            'size': SIZES['mid'],
            'bytes': out_path.stat().st_size,
            'seamRms': round(seam, 2),
            'p95StepRms': round(p95_step, 2),
            'maxStepRms': round(max_step, 2),
        }

    # 3. FLOOR layers (all 4 natively generated!)
    floor_specs = {
        'spring': ('white', False),
        'summer': ('white', True),
        'autumn': ('white', False),
        'winter': ('magenta', True),
    }
    for season, (sky_mode, fix_half_splice) in floor_specs.items():
        raw = np.asarray(Image.open(RAW_DIR / f'{season}-floor.jpg').convert('RGB'))
        rgba = extract_top_sky_alpha(raw, sky_mode)
        clean = strip_half_repeat_seam(rgba) if fix_half_splice else make_seamless_horizontal(rgba, seam_width_ratio=0.20)
        out_img = crop_to_content_band(clean, SIZES['floor'], pad_top_ratio=0.04)
        out_path = OUT_DIR / f'{season}-floor.webp'
        out_img.save(out_path, 'WEBP', lossless=False, quality=84, alpha_quality=90, method=6)
        seam, p95_step, max_step = seam_delta_rms(out_path)
        report[f'{season}-floor'] = {
            'size': SIZES['floor'],
            'bytes': out_path.stat().st_size,
            'seamRms': round(seam, 2),
            'p95StepRms': round(p95_step, 2),
            'maxStepRms': round(max_step, 2),
        }

    return report


def render_preview(preview_path: Path) -> None:
    """Render a 1.5x tiled composite preview of all 4 seasons to verify seams visually."""
    w = int(TARGET_W * 1.5)
    h_row = 360
    canvas = Image.new('RGB', (w, h_row * 4), (0, 0, 0))
    scale_f = h_row / SIZES['far'][1]
    for row, season in enumerate(SEASONS):
        far = Image.open(OUT_DIR / f'{season}-far.webp').convert('RGB')
        mid = Image.open(OUT_DIR / f'{season}-mid.webp').convert('RGBA')
        flr = Image.open(OUT_DIR / f'{season}-floor.webp').convert('RGBA')
        layer_far = far.resize((TARGET_W, h_row), Image.Resampling.LANCZOS)
        layer_mid = mid.resize((TARGET_W, int(round(SIZES['mid'][1] * scale_f))), Image.Resampling.LANCZOS)
        layer_flr = flr.resize((TARGET_W, int(round(SIZES['floor'][1] * scale_f))), Image.Resampling.LANCZOS)
        row_img = Image.new('RGBA', (w, h_row))
        row_img.paste(layer_far.convert('RGBA'), (0, 0))
        row_img.paste(layer_far.convert('RGBA'), (TARGET_W, 0))
        mid_y = h_row - layer_mid.height
        flr_y = h_row - layer_flr.height
        for tile_x in (-240, -240 + TARGET_W, -240 + TARGET_W * 2):
            if tile_x < w and tile_x + TARGET_W > 0:
                row_img.alpha_composite(layer_mid, (tile_x, mid_y))
        for tile_x in (-500, -500 + TARGET_W, -500 + TARGET_W * 2):
            if tile_x < w and tile_x + TARGET_W > 0:
                row_img.alpha_composite(layer_flr, (tile_x, flr_y))
        canvas.paste(row_img.convert('RGB'), (0, row * h_row))
    preview_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(preview_path, 'PNG')


def verify(report: dict[str, dict[str, object]]) -> None:
    total_bytes = sum(int(item['bytes']) for item in report.values())
    for key, info in report.items():
        if int(info['bytes']) > 120_000:
            raise AssertionError(f'{key} exceeds 120 KB budget: {info["bytes"]} bytes')
        if float(info['seamRms']) > max(12.0, float(info['p95StepRms']) * 1.55):
            raise AssertionError(f'{key} horizontal wrap seam RMS too high: {info["seamRms"]} vs p95 step {info["p95StepRms"]}')
        if not key.endswith('-far'):
            arr = np.asarray(Image.open(OUT_DIR / f'{key}.webp').convert('RGBA'))
            if np.max(arr[:2, :, 3]) > 20:
                raise AssertionError(f'{key} top rows not transparent')
    if total_bytes > 750_000:
        raise AssertionError(f'Total parallax payload too large: {total_bytes} bytes')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify', action='store_true')
    parser.add_argument('--preview', type=Path, default=None)
    args = parser.parse_args()

    report = build_all()
    if args.verify:
        verify(report)
    if args.preview:
        render_preview(args.preview)

    total = sum(int(item['bytes']) for item in report.values())
    print(json.dumps({'totalBytes': total, 'layers': report}, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
