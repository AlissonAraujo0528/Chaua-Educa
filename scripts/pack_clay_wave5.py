#!/usr/bin/env python3
"""Pack V3 Wave 5 clay stop-motion scenery: refuge, season-particles, and far parallax layers."""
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


def fit_centered(img: Image.Image, size: int, margin: int) -> Image.Image:
    bbox = img.getbbox()
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if not bbox:
        return out
    crop = img.crop(bbox)
    max_dim = size - margin * 2
    scale = min(max_dim / crop.width, max_dim / crop.height)
    nw = max(1, round(crop.width * scale))
    nh = max(1, round(crop.height * scale))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)
    ox = (size - nw) // 2
    oy = (size - nh) // 2
    out.paste(resized, (ox, oy), resized)
    return out


def pack_refuge() -> str:
    src = Image.open(ARTIFACTS / "clay_refugio_v3_1798150197145.jpg").convert("RGBA")
    cleaned = remove_bg_flood(src, min_luma=230, max_sat=22, fringe_luma=204)
    out = cleaned.resize((1088, 816), Image.Resampling.LANCZOS)
    dst = ROOT / "Chaua-Educa-main/assets/v10/refugio-do-bando.webp"
    out.save(dst, "WEBP", quality=86, method=6, lossless=False)
    sha = hashlib.sha256(dst.read_bytes()).hexdigest()
    print(f"PACKED {dst.relative_to(ROOT)}: {out.size}, {dst.stat().st_size}B, sha256={sha}")
    return sha


def pack_season_particles() -> str:
    src = Image.open(ARTIFACTS / "clay_season_particles_v3_1798150189193.jpg").convert("RGBA")
    cw, ch = src.width / 2, src.height / 2
    sheet = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    for r in range(2):
        for c in range(2):
            box = (round(c * cw), round(r * ch), round((c + 1) * cw), round((r + 1) * ch))
            cleaned = remove_bg_flood(src.crop(box), min_luma=236, max_sat=18, fringe_luma=210)
            sheet.paste(fit_centered(cleaned, 128, margin=12), (c * 128, r * 128))
    dst = ROOT / "Chaua-Educa-main/assets/v10/season-particles.webp"
    sheet.save(dst, "WEBP", quality=86, method=6, lossless=False)
    sha = hashlib.sha256(dst.read_bytes()).hexdigest()
    print(f"PACKED {dst.relative_to(ROOT)}: {sheet.size}, {dst.stat().st_size}B, sha256={sha}")
    return sha


def pack_far(src_name: str, key: str) -> str:
    src = Image.open(ARTIFACTS / src_name).convert("RGB")
    out = src.resize((1024, 576), Image.Resampling.LANCZOS)
    dst = ROOT / f"Chaua-Educa-main/assets/v10/parallax/{key}.webp"
    out.save(dst, "WEBP", quality=82, method=6, lossless=False)
    sha = hashlib.sha256(dst.read_bytes()).hexdigest()
    print(f"PACKED {dst.relative_to(ROOT)}: {out.size}, {dst.stat().st_size}B, sha256={sha}")
    return sha


def update_manifest(updates: list[tuple[str, str]]):
    am_path = ROOT / "Chaua-Educa-main/js/asset-manifest.mjs"
    text = am_path.read_text("utf-8")
    for pattern, sha in updates:
        text, count = re.subn(pattern, rf"\g<1>{sha}\g<2>", text, count=1)
        if count != 1:
            raise RuntimeError(f"Failed to update manifest for pattern: {pattern}")
    am_path.write_text(text, "utf-8")
    print("Updated asset-manifest.mjs")


def main():
    refuge_sha = pack_refuge()
    particles_sha = pack_season_particles()
    spring_sha = pack_far("clay_spring_far_v3_1798150199358.jpg", "spring-far")
    summer_sha = pack_far("clay_summer_far_v3_1798150208889.jpg", "summer-far")
    winter_sha = pack_far("clay_winter_far_v3_1798150193314.jpg", "winter-far")
    update_manifest([
        (r"('flock-refuge':\{[^}]*?sha256:')[0-9a-f]{64}(')", refuge_sha),
        (r"('season-particles':\{[^}]*?sha256:')[0-9a-f]{64}(')", particles_sha),
        (r"('spring-far':')[0-9a-f]{64}(')", spring_sha),
        (r"('summer-far':')[0-9a-f]{64}(')", summer_sha),
        (r"('winter-far':')[0-9a-f]{64}(')", winter_sha),
    ])


if __name__ == "__main__":
    main()
