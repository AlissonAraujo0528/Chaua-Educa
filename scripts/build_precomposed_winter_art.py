#!/usr/bin/env python3
"""Bake and pack only the visible caps from the approved tree and snow art."""
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "Chaua-Educa-main"
WINTER = GAME / "assets/Seasons/Winter"
OUT = WINTER / "Precomposed"
JS = GAME / "js"
LEVELS, PAGE_STAGES, GUTTER = 16, 4, 2
FAMILIES = ("lower", "upper", "special")


def rgba(path):
    with Image.open(path) as image:
        return image.convert("RGBA")


def accumulation_map(base, snow, kind, variant):
    """Time of deposition at every pixel of the authored snow, starting from contact."""
    wood = np.asarray(base)
    art = np.asarray(snow)
    opaque = wood[:, :, 3] > 110
    if kind == "special":
        # The special sheet contains complete painted trunks. Extract only
        # bright, neutral/cold pixels that differ from the original wood.
        r, g, b, alpha = np.moveaxis(art.astype(np.int16), -1, 0)
        changed = np.abs(art.astype(np.int16) - wood.astype(np.int16)).max(axis=2) > 25
        coating = (alpha > 32) & changed & (r > 140) & (g >= r - 3) & (b >= r + 4)
        coating = ndimage.binary_fill_holes(coating)
    else:
        coating = art[:, :, 3] > 30
    labels, count = ndimage.label(coating)
    supported = opaque & ~ndimage.shift(opaque, (1, 0), order=0, prefilter=False)
    surface_distance = ndimage.distance_transform_edt(~supported)
    arrival = np.ones(opaque.shape, dtype=float)
    for label in range(1, count + 1):
        y, x = np.nonzero(labels == label)
        if len(x) < 8:
            continue
        support = surface_distance[y, x]
        # Deposit on the top-facing side or just inside the contact seam.
        # A few separate seed points produce irregular patches that join later.
        candidates = support <= support.min() + 3
        if support.min() > 12:
            continue
        band_y, band_x = y[candidates], x[candidates]
        breadth = np.ptp(x) + 1
        depth = np.ptp(y) + 1
        centers = (.24, .52, .76) if breadth >= 85 else (.53,)
        spread = np.full(len(x), np.inf)
        for i, center in enumerate(centers):
            target_x = x.min() + breadth * (center + .037 * np.sin(variant + i * 2))
            seed = np.argmin(np.abs(band_x-target_x) + surface_distance[band_y, band_x]*.7)
            dx = (x-band_x[seed]) / max(8, breadth * .40)
            dy = (y-band_y[seed]) / max(4, depth * .56)
            spread = np.minimum(spread, np.hypot(dx, dy) + i * .085)
        irregularity = .025*np.sin(x*.116+y*.195) + .014*np.sin(x*.28-y*.13+variant)
        delay = .045 if kind != "upper" else .105
        arrival[y, x] = np.clip(delay + .55*spread + .07*np.clip(support/25,0,1) + irregularity, .01, .95)
    return arrival


def source_caps():
    geometry = json.loads((JS / "forest-art-data.mjs").read_text().split("FOREST_ART=", 1)[1].rstrip().rstrip(";"))
    out = {}
    for kind in FAMILIES:
        if kind == "special":
            base = rgba(GAME / "assets/v9/tree-variants.webp")
            overlay = rgba(GAME / "assets/v10/tree-variants-snow.webp")
            boxes = [(i % 2 * 256, i // 2 * 256, 256, h) for i, h in enumerate((181, 180, 180, 182))]
        else:
            base = rgba(GAME / f"assets/v7/trees-{kind}.webp")
            overlay = rgba(WINTER / f"trees-{kind}-overlay-04.webp")
            boxes = []
            for frame in geometry[kind]:
                sx, sy, _, _ = frame["rect"]
                cx, _, width, _ = frame["content"]
                splice = frame["spliceY"]
                top = splice if kind == "upper" else 0
                end = min(512, frame["endY"] + 30) if kind == "upper" else splice - 1
                boxes.append((sx + cx, sy + top, width, end - top))
        out[kind] = [(base.crop((x, y, x + w, y + h)), overlay.crop((x, y, x + w, y + h)))
                     for x, y, w, h in boxes]
    return out


def bake(base, snow, kind, level, arrival):
    if level == LEVELS - 1:
        return snow  # Only special caps need a packed final frame.
    progress = level / (LEVELS - 1)
    edge = np.clip((progress-arrival)/.072 + .5, 0, 1)
    # Fine, deterministic changes in opacity suggest powder at the edge.
    y, x = np.indices(edge.shape)
    grain = .94 + .06*np.sin(x*2.49+y*1.71)
    edge *= 1-(1-grain)*(1-edge)
    if level >= 12:
        # Finish the transition to the existing full winter art, including
        # its antialiased edge pixels, before the final atlas takes over.
        edge = np.maximum(edge, ((level-11)/4) ** 2)
    mask = Image.fromarray(np.uint8(np.rint(edge*255)))
    if kind == "special":
        return Image.composite(snow, base, mask)
    coating = snow.copy()
    coating.putalpha(Image.fromarray(np.uint8(np.rint(np.asarray(snow.getchannel("A"))*edge))))
    return Image.alpha_composite(base, coating)


def pack_rows(rows):
    width = max(sum(im.width + 2 * GUTTER for im in row) for _, _, row in rows)
    height = sum(max(im.height for im in row) + 2 * GUTTER for _, _, row in rows)
    canvas = Image.new("RGBA", (width, height))
    coords = []
    y = GUTTER
    for kind, level, row in rows:
        x = GUTTER
        boxes = []
        for im in row:
            canvas.paste(im, (x, y))
            boxes.append([x, y, im.width, im.height])
            x += im.width + 2 * GUTTER
        coords.append((kind, level, boxes))
        y += max(im.height for im in row) + 2 * GUTTER
    return canvas, coords


def save_webp(image, path):
    # Preserve the authored silhouette exactly. High quality WebP keeps
    # the color detail while making the production download practical.
    image.save(path, quality=94, method=4, alpha_quality=100, exact=True)
    assert rgba(path).getchannel("A").tobytes() == image.getchannel("A").tobytes()


def main():
    OUT.mkdir(exist_ok=True)
    sources = source_caps()
    fields = {kind: [accumulation_map(*art, kind, i) for i, art in enumerate(variants)]
              for kind, variants in sources.items()}
    baked = {kind: [None] * LEVELS for kind in FAMILIES}
    for level in range(1, LEVELS):
        for kind, variants in sources.items():
            if level == LEVELS - 1 and kind != "special":
                continue
            baked[kind][level] = [bake(*art, kind, level, fields[kind][i]) for i, art in enumerate(variants)]

    frames = {kind: [None] * LEVELS for kind in FAMILIES}
    pages = []
    for start in range(1, LEVELS, PAGE_STAGES):
        rows = []
        for level in range(start, min(start + PAGE_STAGES, LEVELS)):
            for kind in FAMILIES:
                if baked[kind][level] is not None:
                    rows.append((kind, level, baked[kind][level]))
        page, coords = pack_rows(rows)
        page_idx = len(pages)
        for kind, level, boxes in coords:
            frames[kind][level] = [[page_idx, x, y, w, h] for x, y, w, h in boxes]
        name = f"winter-caps-{page_idx}.webp"
        path = OUT / name
        save_webp(page, path)
        pages.append({"file": name, "width": page.width, "height": page.height,
                      "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        print(name, page.size, path.stat().st_size)

    stage_frames = {kind: [None] * LEVELS for kind in FAMILIES}
    stage_pages = [None] * LEVELS
    for level in range(1, LEVELS):
        rows = [(kind, level, baked[kind][level]) for kind in FAMILIES if baked[kind][level] is not None]
        strip, coords = pack_rows(rows)
        for kind, _, boxes in coords:
            stage_frames[kind][level] = boxes
        name = f"winter-caps-stage-{level:02d}.webp"
        path = OUT / name
        save_webp(strip, path)
        stage_pages[level] = {"stage": level, "file": name, "width": strip.width, "height": strip.height,
                              "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
        print(name, strip.size, path.stat().st_size)

    manifest = {"stages": LEVELS, "pages": pages, "frames": frames,
                "stagePages": stage_pages, "stageFrames": stage_frames}
    (OUT / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
    (JS / "winter-cap-data.mjs").write_text(
        "// Generated by scripts/build_precomposed_winter_art.py.\n"
        f"export const WINTER_CAP_ART={json.dumps(manifest, separators=(',', ':'))};\n"
    )


if __name__ == "__main__":
    main()
