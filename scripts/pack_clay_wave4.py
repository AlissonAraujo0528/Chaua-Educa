#!/usr/bin/env python3
"""Pack V3 Wave 4 clay stop-motion atlases: foods, trees, tree-variants, and PWA icons."""
from collections import deque
import hashlib
import re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/f6886c9f-f59c-422c-9ad5-13769ed6a901")


def remove_bg_flood(cell_img: Image.Image, min_luma: int = 232, max_sat: int = 22, fringe_luma: int = 205) -> Image.Image:
    rgba = cell_img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q = deque()

    def is_bg(r: int, g: int, b: int) -> bool:
        return min(r, g, b) >= min_luma and (max(r, g, b) - min(r, g, b)) <= max_sat

    def push(x: int, y: int):
        idx = y * w + x
        if visited[idx]:
            return
        r, g, b, _ = px[x, y]
        if is_bg(r, g, b):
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

    # Second pass: soften neutral light anti-aliasing fringe adjacent to transparency
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if px[x - 1, y][3] == 0 or px[x + 1, y][3] == 0 or px[x, y - 1][3] == 0 or px[x, y + 1][3] == 0:
                spread = max(r, g, b) - min(r, g, b)
                if min(r, g, b) >= fringe_luma and spread <= 24:
                    px[x, y] = (r, g, b, 0)
                elif min(r, g, b) >= 186 and spread <= 26:
                    px[x, y] = (r, g, b, int(a * 0.42))

    return rgba


def fit_centered(img: Image.Image, size: int, margin: int, anchor: str = "center") -> Image.Image:
    bbox = img.getbbox()
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if not bbox:
        return out
    crop = img.crop(bbox)
    max_w = size - margin * 2
    max_h = size - margin if anchor in ("top", "bottom") else size - margin * 2
    scale = min(max_w / crop.width, max_h / crop.height)
    nw = max(1, round(crop.width * scale))
    nh = max(1, round(crop.height * scale))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    ox = (size - nw) // 2
    if anchor == "top":
        oy = 0
    elif anchor == "bottom":
        oy = size - nh - max(4, margin // 3)
    else:
        oy = (size - nh) // 2
    out.paste(resized, (ox, oy), resized)
    return out


def pack_foods():
    src = Image.open(ARTIFACTS / "clay_foods_v3_1798149967107.jpg").convert("RGBA")
    cols, rows = 4, 3
    cw, ch = src.width / cols, src.height / rows
    items = []
    for r in range(rows):
        for c in range(cols):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            cell = src.crop(box)
            # Slightly more aggressive neutral threshold to clean soft studio ground shadow
            cleaned = remove_bg_flood(cell, min_luma=216, max_sat=18, fringe_luma=196)
            items.append(fit_centered(cleaned, 128, margin=10, anchor="center"))

    # Match original 8x6 (1024x768) layout: 2 items per row, each repeated 4 times horizontally
    sheet = Image.new("RGBA", (1024, 768), (0, 0, 0, 0))
    for i, item in enumerate(items):
        row = i // 2
        col_base = (i % 2) * 4
        for rep in range(4):
            sheet.paste(item, ((col_base + rep) * 128, row * 128), item)

    dst = ROOT / "Chaua-Educa-main/assets/runtime/foods.webp"
    sheet.save(dst, "WEBP", quality=86, method=6, lossless=False)
    print(f"PACKED {dst.relative_to(ROOT)}: {sheet.size}, {dst.stat().st_size}B")


def pack_tree_grid(src_name: str, dst_rel: str, cell_size: int, anchor: str, margin: int) -> str:
    src = Image.open(ARTIFACTS / src_name).convert("RGBA")
    cw, ch = src.width / 2, src.height / 2
    sheet = Image.new("RGBA", (cell_size * 2, cell_size * 2), (0, 0, 0, 0))
    for r in range(2):
        for c in range(2):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            cleaned = remove_bg_flood(src.crop(box), min_luma=232, max_sat=20, fringe_luma=206)
            packed = fit_centered(cleaned, cell_size, margin=margin, anchor=anchor)
            sheet.paste(packed, (c * cell_size, r * cell_size), packed)

    dst = ROOT / dst_rel
    sheet.save(dst, "WEBP", quality=86, method=6, lossless=False)
    sha = hashlib.sha256(dst.read_bytes()).hexdigest()
    print(f"PACKED {dst_rel}: {sheet.size}, {dst.stat().st_size}B, sha256={sha}")
    return sha


def pack_pwa_icons():
    src = Image.open(ARTIFACTS / "clay_app_icon_v3_1798149961701.jpg").convert("RGBA")
    for name, sz in [("icon-512.png", 512), ("icon-192.png", 192), ("favicon.png", 32)]:
        out = src.resize((sz, sz), Image.Resampling.LANCZOS)
        dst = ROOT / "Chaua-Educa-main/images" / name
        out.save(dst, "PNG", optimize=True)
        print(f"PACKED {dst.relative_to(ROOT)}: {out.size}, {dst.stat().st_size}B")


def update_tree_variants_hash(sha: str):
    am_path = ROOT / "Chaua-Educa-main/js/asset-manifest.mjs"
    text = am_path.read_text("utf-8")
    text, count = re.subn(
        r"('tree-variants':\{[^}]*?sha256:')[0-9a-f]{64}(')",
        rf"\g<1>{sha}\g<2>",
        text,
        count=1,
    )
    if count != 1:
        raise RuntimeError("Failed to update tree-variants sha256 in asset-manifest.mjs")
    am_path.write_text(text, "utf-8")
    print("Updated tree-variants sha256 in asset-manifest.mjs")


def main():
    pack_foods()
    pack_tree_grid("clay_trees_lower_v3_1798149953687.jpg", "Chaua-Educa-main/assets/v7/trees-lower.webp", 512, "bottom", 24)
    pack_tree_grid("clay_trees_upper_v3_1798149957912.jpg", "Chaua-Educa-main/assets/v7/trees-upper.webp", 512, "top", 24)
    variants_sha = pack_tree_grid("clay_tree_variants_v3_1798149958778.jpg", "Chaua-Educa-main/assets/v9/tree-variants.webp", 256, "bottom", 12)
    update_tree_variants_hash(variants_sha)
    pack_pwa_icons()


if __name__ == "__main__":
    main()
