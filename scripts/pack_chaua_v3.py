#!/usr/bin/env python3
"""Pack V3 Chauá editorial gouache spritesheets into standardized WebP VP8X atlases."""
from collections import deque
import hashlib
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f6886c9f-f59c-422c-9ad5-13769ed6a901")

SPECS = [
    {
        "src": ARTIFACTS / "chaua_flight_v3_raw_1798127436895.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/parrot/fly/flight.webp",
        "cols": 4,
        "rows": 2,
        "cell": 256,
        "manifest_key": "parrot-flight",
        "margin": 8,
        "dy": -8,
        "frame_offsets": {2: (-2, 0), 3: (0, -2)},
    },
    {
        "src": ARTIFACTS / "chaua_bite_v3_raw_1798127455801.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/parrot/animations/bite.webp",
        "cols": 2,
        "rows": 1,
        "cell": 256,
        "manifest_key": "parrot-bite",
        "margin": 12,
        "dy": -6,
    },
    {
        "src": ARTIFACTS / "chaua_impact_v3_raw_1798127456004.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/parrot/animations/impact.webp",
        "cols": 3,
        "rows": 2,
        "cell": 256,
        "manifest_key": "parrot-impact",
        "margin": 10,
        "dy": 0,
    },
]


def is_bg_pixel(r: int, g: int, b: int) -> bool:
    # Near-white flat studio backdrop (high luminance, very low chroma)
    return r >= 232 and g >= 232 and b >= 232 and max(r, g, b) - min(r, g, b) <= 22


def remove_outer_white(cell_img: Image.Image) -> Image.Image:
    rgba = cell_img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q = deque()

    def push(x: int, y: int):
        idx = y * w + x
        if visited[idx]:
            return
        r, g, b, _ = px[x, y]
        if is_bg_pixel(r, g, b):
            visited[idx] = 1
            q.append((x, y))

    for x in range(w):
        push(x, 0)
        push(x, h - 1)
    for y in range(h):
        push(0, y)
        push(w - 1, y)

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        if x > 0:
            push(x - 1, y)
        if x + 1 < w:
            push(x + 1, y)
        if y > 0:
            push(x, y - 1)
        if y + 1 < h:
            push(x, y + 1)

    # Soften 1px white fringe on boundary pixels touching transparency
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if px[x - 1, y][3] == 0 or px[x + 1, y][3] == 0 or px[x, y - 1][3] == 0 or px[x, y + 1][3] == 0:
                if r > 205 and g > 205 and b > 205 and max(r, g, b) - min(r, g, b) <= 28:
                    px[x, y] = (r, g, b, 0)
                elif r > 175 and g > 175 and b > 175 and max(r, g, b) - min(r, g, b) <= 32:
                    px[x, y] = (r, g, b, int(a * 0.45))

    return rgba


def fit_centered(img: Image.Image, cell: int, margin: int, dx: int = 0, dy: int = 0) -> Image.Image:
    bbox = img.getbbox()
    out = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    if not bbox:
        return out
    crop = img.crop(bbox)
    max_dim = cell - margin * 2
    scale = min(max_dim / crop.width, max_dim / crop.height)
    nw = max(1, round(crop.width * scale))
    nh = max(1, round(crop.height * scale))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    ox = max(0, min(cell - nw, (cell - nw) // 2 + dx))
    oy = max(0, min(cell - nh, (cell - nh) // 2 + dy))
    out.paste(resized, (ox, oy), resized)
    return out


def pack_sheet(spec: dict) -> dict:
    src = Image.open(spec["src"]).convert("RGBA")
    cols, rows, cell = spec["cols"], spec["rows"], spec["cell"]
    cw = src.width / cols
    ch = src.height / rows
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (0, 0, 0, 0))
    frame_offsets = spec.get("frame_offsets", {})

    for r in range(rows):
        for c in range(cols):
            idx = r * cols + c
            fdx, fdy = frame_offsets.get(idx, (0, 0))
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            raw_cell = src.crop(box)
            alpha_cell = remove_outer_white(raw_cell)
            packed = fit_centered(alpha_cell, cell, spec["margin"], fdx, spec.get("dy", 0) + fdy)
            sheet.paste(packed, (c * cell, r * cell), packed)

    # Save with WebP VP8X alpha container (lossy q86 keeps crisp gouache outlines + tiny size)
    sheet.save(spec["dst"], "WEBP", quality=86, method=6, lossless=False)
    data = spec["dst"].read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    print(f"PACKED {spec['dst'].relative_to(ROOT)}: {sheet.width}x{sheet.height}, {len(data)} bytes, sha256={sha}")
    return {
        "rel": str(spec["dst"].relative_to(ROOT)),
        "bytes": len(data),
        "sha256": sha,
        "width": sheet.width,
        "height": sheet.height,
        "key": spec["manifest_key"],
    }


def main():
    results = [pack_sheet(s) for s in SPECS]

    # Update scripts/spritesheets.manifest.json
    manifest_path = ROOT / "scripts/spritesheets.manifest.json"
    manifest = json.loads(manifest_path.read_text("utf-8"))
    by_path = {r["rel"]: r for r in results}
    for entry in manifest["spritesheets"]:
        if entry["path"] in by_path:
            r = by_path[entry["path"]]
            entry["bytes"] = r["bytes"]
            entry["sha256"] = r["sha256"]
            entry["width"] = r["width"]
            entry["height"] = r["height"]
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", "utf-8")

    # Update Chaua-Educa-main/js/asset-manifest.mjs hashes
    am_path = ROOT / "Chaua-Educa-main/js/asset-manifest.mjs"
    am_text = am_path.read_text("utf-8")
    for r in results:
        import re
        pattern = rf"('{re.escape(r['key'])}':\{{[^}}]*?sha256:')[0-9a-f]{{64}}(')"
        am_text, count = re.subn(pattern, rf"\g<1>{r['sha256']}\g<2>", am_text, count=1)
        if count != 1:
            raise RuntimeError(f"Failed to update sha256 for {r['key']} in asset-manifest.mjs")
    am_path.write_text(am_text, "utf-8")
    print("Updated spritesheets.manifest.json and asset-manifest.mjs")


if __name__ == "__main__":
    main()
