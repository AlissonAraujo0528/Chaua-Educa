#!/usr/bin/env python3
"""Pack all V3 3D clay stop-motion spritesheets into WebP VP8X atlases with clean alpha."""
from collections import deque
import hashlib
import json
import re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f6886c9f-f59c-422c-9ad5-13769ed6a901")

SPECS = [
    # Wave 1 — Chauá (protagonist)
    {
        "src": ARTIFACTS / "clay_chaua_flight_v3_1798137989889.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/parrot/fly/flight.webp",
        "cols": 4, "rows": 2, "cell": 256, "margin": 8, "dy": -6,
        "manifest_key": "parrot-flight",
        "collision_parts": [[-3, 2, 18, 14], [32, -15, 12, 13]],
        "collision_draw": 160.16,
    },
    {
        "src": ARTIFACTS / "clay_chaua_bite_v3_1798138008231.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/parrot/animations/bite.webp",
        "cols": 2, "rows": 1, "cell": 256, "margin": 12, "dy": -4,
        "manifest_key": "parrot-bite",
    },
    {
        "src": ARTIFACTS / "clay_chaua_impact_v3_1798138010302.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/parrot/animations/impact.webp",
        "cols": 3, "rows": 2, "cell": 256, "margin": 10, "dy": 0,
        "manifest_key": "parrot-impact",
    },
    # Wave 2 — Hawk
    {
        "src": ARTIFACTS / "clay_hawk_flight_v3_1798138040992.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/hawk/fly/flight.webp",
        "cols": 4, "rows": 2, "cell": 320, "margin": 10, "dy": 12,
        "manifest_key": "hawk-flight",
        "collision_parts": [[-12, 35, 31, 22], [-72, 13, 18, 12]],
        "collision_draw": 280.0,
    },
    {
        "src": ARTIFACTS / "clay_hawk_strike_v3_1798138040197.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/hawk/animations/strike.webp",
        "cols": 2, "rows": 2, "cell": 320, "margin": 12, "dy": 0,
        "manifest_key": "hawk-strike",
    },
    {
        "src": ARTIFACTS / "clay_hawk_stunned_v3b_1798138077052.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/hawk/animations/stunned.webp",
        "cols": 3, "rows": 2, "cell": 320, "margin": 12, "dy": 0,
        "manifest_key": "hawk-stunned",
    },
    # Wave 3 — Snake (5/5 complete!)
    {
        "src": ARTIFACTS / "clay_snake_idle_v3_1798138075785.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/snake/base/idle.webp",
        "cols": 4, "rows": 2, "cell": 384, "margin": 42, "dx": -44, "dy": 22,
        "manifest_key": "snake-idle",
    },
    {
        "src": ARTIFACTS / "clay_snake_attack_v3_1798138070583.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/snake/attack/attack.webp",
        "cols": 4, "rows": 2, "cell": 384, "margin": 42, "dx": -44, "dy": 22,
        "manifest_key": "snake-attack",
    },
    {
        "src": ARTIFACTS / "clay_snake_high_v3_1798138110565.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/snake/attack/high.webp",
        "cols": 4, "rows": 2, "cell": 384, "margin": 42, "dx": -44, "dy": 22,
        "manifest_key": "snake-high",
    },
    {
        "src": ARTIFACTS / "clay_snake_sweep_v3_1798138102005.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/snake/attack/sweep.webp",
        "cols": 4, "rows": 2, "cell": 384, "margin": 42, "dx": -44, "dy": 22,
        "manifest_key": "snake-sweep",
    },
    {
        "src": ARTIFACTS / "clay_snake_stunned_v3_1798146472621.jpg",
        "dst": ROOT / "Chaua-Educa-main/public/snake/reactions/stunned.webp",
        "cols": 4, "rows": 2, "cell": 384, "margin": 42, "dx": -44, "dy": 22,
        "manifest_key": "snake-stunned",
    },
    # Power-up icons (2/2 complete!)
    {
        "src": ARTIFACTS / "clay_feather_v3_1798146487589.jpg",
        "dst": ROOT / "Chaua-Educa-main/assets/v4/feather.webp",
        "cols": 1, "rows": 1, "cell": 384, "margin": 24, "dy": 0,
        "manifest_key": "icon-feather",
    },
    {
        "src": ARTIFACTS / "clay_shield_v3_1798146486878.jpg",
        "dst": ROOT / "Chaua-Educa-main/assets/v4/shield.webp",
        "cols": 1, "rows": 1, "cell": 384, "margin": 24, "dy": 0,
        "manifest_key": "icon-shield",
    },
]


def is_bg_pixel(r: int, g: int, b: int) -> bool:
    return r >= 234 and g >= 234 and b >= 234 and max(r, g, b) - min(r, g, b) <= 20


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

    # Gentle fringe cleanup on outer anti-aliased boundary pixels
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if px[x - 1, y][3] == 0 or px[x + 1, y][3] == 0 or px[x, y - 1][3] == 0 or px[x, y + 1][3] == 0:
                if r > 212 and g > 212 and b > 212 and max(r, g, b) - min(r, g, b) <= 26:
                    px[x, y] = (r, g, b, 0)
                elif r > 188 and g > 188 and b > 188 and max(r, g, b) - min(r, g, b) <= 30:
                    px[x, y] = (r, g, b, int(a * 0.45))

    return rgba


def fit_frame(img: Image.Image, cell: int, margin: int, dy: int = 0, dx: int = 0) -> Image.Image:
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


def align_for_collision(frame: Image.Image, parts: list, draw_size: float) -> Image.Image:
    cell = frame.width
    factor = draw_size / cell
    alpha = frame.getchannel("A")

    def min_coverage(dx: int, dy: int) -> float:
        worst = 1.0
        for pdx, pdy, rx, ry in parts:
            samples = [
                (pdx + x * rx, pdy + y * ry)
                for y in [-0.7, -0.35, 0, 0.35, 0.7]
                for x in [-0.7, -0.35, 0, 0.35, 0.7]
                if x * x + y * y <= 0.49
            ]
            hits = 0
            for sx, sy in samples:
                px = round(cell / 2 + sx / factor - dx)
                py = round(cell / 2 + sy / factor - dy)
                if 0 <= px < cell and 0 <= py < cell and alpha.getpixel((px, py)) >= 112:
                    hits += 1
            worst = min(worst, hits / len(samples))
        return worst

    if min_coverage(0, 0) >= 1.0:
        return frame

    candidates = []
    for dy in range(-36, 37, 2):
        for dx in range(-28, 29, 2):
            cov = min_coverage(dx, dy)
            if cov >= 1.0:
                candidates.append((dx * dx + dy * dy, dx, dy))
    if not candidates:
        return frame
    _, bdx, bdy = min(candidates)
    shifted = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    shifted.paste(frame, (bdx, bdy), frame)
    return shifted


def pack_sheet(spec: dict) -> dict:
    src = Image.open(spec["src"]).convert("RGBA")
    cols, rows, cell = spec["cols"], spec["rows"], spec["cell"]
    cw = src.width / cols
    ch = src.height / rows
    sheet = Image.new("RGBA", (cols * cell, rows * cell), (0, 0, 0, 0))
    parts = spec.get("collision_parts")
    draw_size = spec.get("collision_draw", float(cell))

    for r in range(rows):
        for c in range(cols):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            raw_cell = src.crop(box)
            alpha_cell = remove_outer_white(raw_cell)
            packed = fit_frame(alpha_cell, cell, spec["margin"], spec.get("dy", 0), spec.get("dx", 0))
            if parts:
                packed = align_for_collision(packed, parts, draw_size)
            sheet.paste(packed, (c * cell, r * cell), packed)

    sheet.save(spec["dst"], "WEBP", quality=85, method=6, lossless=False)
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
    import sys
    prefix = sys.argv[1] if len(sys.argv) > 1 else ""
    selected = [s for s in SPECS if s["manifest_key"].startswith(prefix)] if prefix else SPECS
    results = [pack_sheet(s) for s in selected]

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

    am_path = ROOT / "Chaua-Educa-main/js/asset-manifest.mjs"
    am_text = am_path.read_text("utf-8")
    for r in results:
        if r["key"].startswith("snake-"):
            s_key = r["key"].removeprefix("snake-")
            am_text, count = re.subn(
                rf"(\b{re.escape(s_key)}:\s*')[0-9a-f]{{64}}(')",
                rf"\g<1>{r['sha256']}\g<2>",
                am_text,
                count=1,
            )
            if count != 1:
                raise RuntimeError(f"Failed to update SNAKE_HASHES[{s_key}] in asset-manifest.mjs")
        elif r["key"].startswith("icon-"):
            i_key = r["key"].removeprefix("icon-")
            am_text, count = re.subn(
                rf"(\b{re.escape(i_key)}:\{{[^}}]*?sha256:')[0-9a-f]{{64}}(')",
                rf"\g<1>{r['sha256']}\g<2>",
                am_text,
                count=1,
            )
            if count != 1:
                raise RuntimeError(f"Failed to update icon {i_key} in asset-manifest.mjs")
        else:
            pattern = rf"('{re.escape(r['key'])}':\{{[^}}]*?sha256:')[0-9a-f]{{64}}(')"
            am_text, count = re.subn(pattern, rf"\g<1>{r['sha256']}\g<2>", am_text, count=1)
            if count != 1:
                raise RuntimeError(f"Failed to update sha256 for {r['key']} in asset-manifest.mjs")
    am_path.write_text(am_text, "utf-8")
    print("Updated spritesheets.manifest.json and asset-manifest.mjs")


if __name__ == "__main__":
    main()
