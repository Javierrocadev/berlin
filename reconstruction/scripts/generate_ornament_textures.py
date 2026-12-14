"""Original, periodic architectural PBR maps. No reference pixels are sampled.

Run with the project Python environment. All randomness is seeded; height
derivatives and filtering wrap on both axes. Normal maps use OpenGL +Y.
When CC0 base materials are present (cc0-materials-manifest.json), base surfaces
are preserved unless --include-bases is passed, and ornament maps composite
extra CC0 micro-detail if available.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender/materials"
EXTRA = OUT / "extra"
PLAQUE_OUT = ROOT / "blender/textures/plaque_die_welle_albedo.png"
N = 1024
S = 2048
Y, X = np.mgrid[0:N, 0:N] / N
RNG = np.random.default_rng(20261210)


def periodic_noise(scale=8):
    n = gaussian_filter(RNG.standard_normal((N, N)), scale, mode="wrap")
    return n / max(n.std(), 1e-8)


def _load_extra_detail(stem: str) -> dict[str, np.ndarray] | None:
    """Load optional CC0 micro-detail maps from blender/materials/extra/ if present."""
    albedo_p = EXTRA / f"{stem}_albedo.png"
    rough_p = EXTRA / f"{stem}_roughness.png"
    normal_p = EXTRA / f"{stem}_normal.png"
    if not (albedo_p.is_file() and rough_p.is_file() and normal_p.is_file()):
        return None
    albedo = np.asarray(Image.open(albedo_p).convert("RGB"), dtype=np.float32) / 255.0
    rough = np.asarray(Image.open(rough_p).convert("L"), dtype=np.float32) / 255.0
    normal = np.asarray(Image.open(normal_p).convert("RGB"), dtype=np.float32) / 255.0 * 2.0 - 1.0
    return {"albedo": albedo, "roughness": rough, "normal": normal}


def save(name, kind, array):
    a = np.uint8(np.clip(array, 0, 1) * 255 + 0.5)
    Image.fromarray(a).save(OUT / f"{name}_{kind}.png", optimize=True)


def maps(name, height, color, roughness=0.6, metallic=None, strength=3, detail_normal=None, detail_weight=0.25):
    h = gaussian_filter(height.astype(float), 0.65, mode="wrap")
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    # Image row increases downward, whereas tangent-space V points upward.
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    normal = np.stack((-dx, dy, np.ones_like(h)), axis=-1)
    if detail_normal is not None:
        normal[..., :2] += detail_normal[..., :2] * detail_weight
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    save(name, "normal", normal * 0.5 + 0.5)
    save(name, "height", h)
    save(name, "albedo", color)
    save(name, "roughness", np.broadcast_to(roughness, h.shape))
    if metallic is not None:
        save(name, "metallic", np.broadcast_to(metallic, h.shape))


def _downsample_2x(array: np.ndarray) -> np.ndarray:
    """Box-average 2048x2048 scalar relief into crisp anti-aliased 1024x1024."""
    return array.reshape(N, 2, N, 2).mean(axis=(1, 3))


def _bevel_mask(mask_hi: np.ndarray, soft_sigmas: tuple[float, ...] = (1.6, 4.0, 8.5)) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Compute wrapped sculpted relief, crisp mask, and recessed edge cavity from a 2048x2048 stencil."""
    base = mask_hi.astype(np.float32)
    layers = [gaussian_filter(base, s, mode=("constant", "wrap")) for s in soft_sigmas]
    relief = np.clip(0.38 * base + 0.34 * layers[0] + 0.28 * layers[1], 0.0, 1.0)
    halo = np.clip(layers[2] - base, 0.0, 1.0)
    return _downsample_2x(relief), _downsample_2x(base), _downsample_2x(halo)


def stencil(scroll=True):
    """Supersampled (2048->1024) sculpted botanical frieze and acanthus frame reliefs."""
    im = Image.new("L", (S, S))
    spine_im = Image.new("L", (S, S))
    d = ImageDraw.Draw(im)
    ds = ImageDraw.Draw(spine_im)

    def line(points, width=10, fill=215, target=d):
        for ox in (-S, 0, S):
            target.line([(int(x * S) + ox, int(y * S)) for x, y in points], fill=fill, width=width, joint="curve")

    def leaf(cx, cy, angle, size=0.055, width_ratio=0.38):
        t = np.linspace(0, 2 * np.pi, 56)
        along = np.cos(t) * size
        lobe = 0.74 + 0.26 * np.cos(5 * t)
        across = np.sin(t) * size * width_ratio * lobe
        pts = [
            (cx + a * np.cos(angle) - b * np.sin(angle), cy + a * np.sin(angle) + b * np.cos(angle))
            for a, b in zip(along, across)
        ]
        for ox in (-S, 0, S):
            d.polygon([(int(x * S) + ox, int(y * S)) for x, y in pts], fill=200)
        line(
            [
                (cx - size * 0.92 * np.cos(angle), cy - size * 0.92 * np.sin(angle)),
                (cx + size * 0.95 * np.cos(angle), cy + size * 0.95 * np.sin(angle)),
            ],
            width=4,
            fill=245,
            target=ds,
        )

    if scroll:
        for center in (0.0, 0.5, 1.0):
            for sign in (-1, 1):
                t = np.linspace(0, 2.85 * np.pi, 420)
                r = np.linspace(0.215, 0.008, len(t))
                pts = [(center + sign * 0.16 + sign * rr * np.cos(tt), 0.50 + rr * np.sin(tt)) for rr, tt in zip(r, t)]
                line(pts, width=13, fill=220)
                line(pts, width=5, fill=240, target=ds)
                for k in range(10, 200, 22):
                    x, y = pts[k]
                    leaf(x, y, t[k] + sign * 0.82, 0.048, width_ratio=0.40)
            leaf(center, 0.50, -np.pi / 2, 0.125, width_ratio=0.42)
            for a in (-2.38, -0.76):
                leaf(center, 0.50, a, 0.092, width_ratio=0.38)
        for y, w in ((0.072, 11), (0.102, 7), (0.898, 7), (0.928, 11)):
            line([(0, y), (1, y)], width=w, fill=235)
            line([(0, y), (1, y)], width=max(3, w // 2), fill=250, target=ds)
    else:
        # Carved frame acanthus band + inner/outer bead-and-reel fillets along U.
        for i in range(8):
            cx = (i + 0.5) / 8
            line([(cx - 0.05, 0.44), (cx + 0.05, 0.56)], width=12, fill=215)
            for j in range(5):
                leaf(cx + (j - 2) * 0.018, 0.50 + (j - 2) * 0.018, -1.0, 0.072, width_ratio=0.40)
                leaf(cx + (j - 2) * 0.018, 0.50 + (j - 2) * 0.018, 2.1, 0.072, width_ratio=0.40)
        for y in (0.12, 0.88):
            line([(0, y), (1, y)], width=16, fill=225)
            for b in range(32):
                bx = (b + 0.5) / 32.0
                r_px = int(0.014 * S)
                for ox in (-S, 0, S):
                    ds.ellipse((int(bx * S) + ox - r_px, int(y * S) - r_px, int(bx * S) + ox + r_px, int(y * S) + r_px), fill=245)
        for y in (0.185, 0.815):
            line([(0, y), (1, y)], width=12, fill=210)
            line([(0, y), (1, y)], width=4, fill=240, target=ds)

    base = np.asarray(im, dtype=np.float32) / 255.0
    spine = np.asarray(spine_im, dtype=np.float32) / 255.0
    relief, mask, halo = _bevel_mask(np.maximum(base, spine * 0.55), soft_sigmas=(1.8, 4.5, 10.0))
    spine_ds = _downsample_2x(gaussian_filter(spine, 1.4, mode=("constant", "wrap")))
    height = np.clip(0.76 * relief + 0.24 * spine_ds, 0.0, 1.0)
    return height, mask, halo


def _load_font(candidates, size):
    """Load the first readable TrueType font from candidates or fall back."""
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size)
        except OSError:
            continue
    return ImageFont.load_default()


def generate_plaque_texture():
    """Generate the non-periodic Die Welle museum label texture in blender/textures/."""
    width, height = 1024, 680
    PLAQUE_OUT.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(20261211)
    row_shift = rng.uniform(-2.0, 2.0, size=(height, 1, 1))
    grain = rng.uniform(-1.0, 1.0, size=(height, width, 1))
    base_rgb = np.array([92.0, 62.0, 32.0], dtype=float)[None, None, :]
    arr = np.clip(base_rgb + row_shift + grain, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")
    draw = ImageDraw.Draw(img)

    bold_paths = ("C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf")
    reg_paths = ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf")
    f_bold_36 = _load_font(bold_paths, 36)
    f_bold_30 = _load_font(bold_paths, 30)
    f_reg_22 = _load_font(reg_paths, 22)
    f_reg_20 = _load_font(reg_paths, 20)
    ink = (236, 232, 218)

    draw.text((932, 96), "183", fill=ink, font=f_bold_30, anchor="ra")
    draw.text((92, 172), "Gustave Courbet", fill=ink, font=f_bold_36)
    draw.text((92, 218), "1819 Ornans \u2013 1877 La Tour-de-Peilz", fill=ink, font=f_reg_22)
    draw.text((92, 286), "Die Welle", fill=ink, font=f_bold_36)
    bbox = draw.textbbox((92, 286), "Die Welle", font=f_bold_36)
    draw.text((bbox[2] + 14, 299), "1870", fill=ink, font=f_reg_22)
    draw.text((92, 334), "The Wave", fill=ink, font=f_bold_30)
    draw.text((92, 412), "Schenkung von Guido Henckel von Donnersmarck 1906", fill=ink, font=f_reg_20)

    img.save(PLAQUE_OUT, optimize=True)
    print(f"Generated plaque label texture at {PLAQUE_OUT}")


def generate_ornaments():
    """Generate the 4 museum-specific architectural ornament PBR sets."""
    white_cc0 = _load_extra_detail("white_plaster")
    dado_cc0 = _load_extra_detail("dado_green")
    gold_cc0 = _load_extra_detail("gold_patina")

    # 1. Ceiling diamond coffered vault with central rosette medallion, beaded rib, and plaster micro-grain.
    u = X + Y
    w = X - Y
    du = np.abs((u + 0.5) % 1 - 0.5)
    dv = np.abs((w + 0.5) % 1 - 0.5)
    edge = np.maximum(du, dv)
    h = 0.20 + 0.36 * np.exp(-((edge - 0.47) / 0.015) ** 2)
    for level, amp in ((0.405, 0.17), (0.35, 0.13), (0.295, 0.085)):
        h += amp * np.exp(-((edge - level) / 0.011) ** 2)
    along = np.where(du > dv, w, u)
    bead = np.exp(-(((along * 10 + 0.5) % 1 - 0.5) / 0.19) ** 2) * np.exp(-((edge - 0.46) / 0.022) ** 2)
    h += 0.16 * bead
    # Subtle sculpted central rosette inside each diamond coffer.
    r_center = np.hypot(du, dv)
    theta = np.arctan2(dv, du + 1e-6)
    rosette = np.exp(-((r_center - 0.065) / 0.016) ** 2) * (0.65 + 0.35 * np.cos(8 * theta))
    rosette += 0.8 * np.exp(-(r_center / 0.026) ** 2)
    h += 0.095 * rosette

    cream = np.array([0.785, 0.760, 0.660])[None, None, :]
    cavity = np.clip((h - 0.18) / 0.55, 0.0, 1.0)
    plaster_grain = (white_cc0["albedo"].mean(axis=-1) - float(white_cc0["albedo"].mean())) * 0.45 if white_cc0 else periodic_noise(5) * 0.006
    col = cream + (h[..., None] - 0.30) * 0.20 + (cavity[..., None] - 0.35) * 0.04 + plaster_grain[..., None]
    ceil_rough = np.clip(0.84 - 0.05 * cavity + ((white_cc0["roughness"] - float(white_cc0["roughness"].mean())) * 0.5 if white_cc0 else 0.0), 0.72, 0.92)
    maps("ceiling_coffer", h, col, ceil_rough, strength=12, detail_normal=white_cc0["normal"] if white_cc0 else None, detail_weight=0.30)

    # 2. Frieze scroll: supersampled sculpted gold scroll relief over textured dark museum green.
    frieze_h, frieze_mask, frieze_halo = stencil(True)
    gold_base = np.array([0.58, 0.51, 0.31])[None, None, :]
    green_base = np.array([0.21, 0.245, 0.14])[None, None, :]
    if dado_cc0 is not None:
        green_tex = green_base + (dado_cc0["albedo"] - dado_cc0["albedo"].mean(axis=(0, 1), keepdims=True)) * 0.7
    else:
        green_tex = green_base + periodic_noise(4)[..., None] * 0.008
    if gold_cc0 is not None:
        gold_tex = gold_base + (gold_cc0["albedo"] - gold_cc0["albedo"].mean(axis=(0, 1), keepdims=True)) * 0.7
    else:
        gold_tex = gold_base
    # Antiqued shadow around raised scrollwork + bright highlights on leaf spines.
    gold_shaded = gold_tex * (0.86 + 0.32 * frieze_h[..., None])
    green_shaded = green_tex * (1.0 - 0.22 * frieze_halo[..., None])
    frieze_col = green_shaded + (gold_shaded - green_shaded) * np.clip(frieze_mask[..., None] * 0.92 + frieze_h[..., None] * 0.25, 0.0, 1.0)
    frieze_rough = np.clip(0.65 - 0.34 * frieze_h + (0.04 * (dado_cc0["roughness"] - float(dado_cc0["roughness"].mean())) if dado_cc0 else 0.0), 0.26, 0.74)
    frieze_metal = np.clip(0.82 * np.maximum(frieze_mask, frieze_h * 0.7), 0.0, 0.88)
    frieze_detail_n = dado_cc0["normal"] if dado_cc0 is not None else None
    maps("frieze_scroll", frieze_h, frieze_col, frieze_rough, frieze_metal, strength=5, detail_normal=frieze_detail_n, detail_weight=0.22)

    # 3. Dado Greek key trim: supersampled beveled meander relief.
    trim = Image.new("L", (S, S))
    d = ImageDraw.Draw(trim)
    for i in range(-1, 17):
        x = i * S / 16
        a = S / 16
        pts = [
            (x, 0.75 * S),
            (x, 0.25 * S),
            (x + a * 0.8, 0.25 * S),
            (x + a * 0.8, 0.62 * S),
            (x + a * 0.35, 0.62 * S),
            (x + a * 0.35, 0.43 * S),
            (x + a * 0.6, 0.43 * S),
        ]
        d.line(pts, fill=235, width=18, joint="curve")
    d.line([(0, 0.1 * S), (S, 0.1 * S)], fill=245, width=18)
    d.line([(0, 0.9 * S), (S, 0.9 * S)], fill=245, width=18)
    trim_h, trim_mask, trim_halo = _bevel_mask(np.asarray(trim, dtype=np.float32) / 255.0, soft_sigmas=(1.6, 4.0, 9.0))
    trim_gold = gold_tex * (0.88 + 0.28 * trim_h[..., None])
    trim_green = green_tex * (1.0 - 0.20 * trim_halo[..., None])
    trim_col = trim_green + (trim_gold - trim_green) * np.clip(trim_mask[..., None] * 0.90 + trim_h[..., None] * 0.25, 0.0, 1.0)
    trim_rough = np.clip(0.42 - 0.16 * trim_h, 0.24, 0.48)
    maps("dado_trim", trim_h, trim_col, trim_rough, np.clip(0.86 * np.maximum(trim_mask, trim_h * 0.7), 0.0, 0.90), strength=5, detail_normal=frieze_detail_n, detail_weight=0.18)

    # 4. Carved gilded frame acanthus: sculpted relief with antiqued crevices and burnished ridges.
    frame_h, frame_mask, frame_halo = stencil(False)
    patina_var = (gold_cc0["albedo"] - gold_cc0["albedo"].mean(axis=(0, 1), keepdims=True)) * 0.65 if gold_cc0 is not None else 0.0
    patina_r = (gold_cc0["roughness"] - float(gold_cc0["roughness"].mean())) * 0.35 if gold_cc0 is not None else 0.0
    frame_ground = np.array([0.52, 0.33, 0.085])[None, None, :] + patina_var
    frame_crest = np.array([0.82, 0.62, 0.23])[None, None, :] + patina_var
    crevice_shade = 1.0 - 0.26 * frame_halo[..., None]
    blend = np.clip(0.65 * frame_h[..., None] + 0.35 * frame_mask[..., None], 0.0, 1.0)
    frame_col = (frame_ground + (frame_crest - frame_ground) * blend) * crevice_shade
    frame_rough = np.clip(0.45 - 0.22 * frame_h + 0.08 * frame_halo + patina_r, 0.20, 0.54)
    maps("frame_acanthus", frame_h, frame_col, frame_rough, strength=8.5, detail_normal=gold_cc0["normal"] if gold_cc0 else None, detail_weight=0.20)


def generate_fallback_bases():
    """Generate procedural base maps only when CC0 base maps are not active."""
    grain = periodic_noise(1)
    maps("terracotta_plaster", 0.5 + grain * 0.035, np.broadcast_to([0.634, 0.276, 0.185], (N, N, 3)), 0.82 + grain * 0.012, strength=0.6)
    warp = 0.9 * np.sin(2 * np.pi * Y) + 0.25 * np.sin(2 * np.pi * (2 * X + 3 * Y))
    veins = np.exp(-((np.sin(2 * np.pi * (3 * X + 2 * Y) + warp)) / 0.055) ** 2)
    broad = periodic_noise(18) * 0.025
    for name, color in (("marble_red", [0.52, 0.285, 0.18]), ("marble_dark", [0.16, 0.205, 0.15]), ("marble_cream", [0.70, 0.68, 0.56])):
        col = np.array(color) + broad[..., None] + veins[..., None] * 0.12
        maps(name, 0.5 + veins * 0.025, col, 0.16 + veins * 0.05, strength=0.4)
    phase = 2 * np.pi * (24 * Y) + 0.6 * np.sin(2 * np.pi * X) + 0.3 * np.sin(2 * np.pi * (3 * X + Y))
    grain = np.sin(phase) * 0.5 + np.sin(phase * 3) * 0.18
    maps("walnut", 0.5 + grain * 0.04, np.array([0.29, 0.17, 0.078]) + grain[..., None] * 0.027, 0.36 + grain * 0.03, strength=0.6)


def main():
    parser = argparse.ArgumentParser(description="Generate museum ornament PBR maps and plaque texture.")
    parser.add_argument("--ornaments-only", action="store_true", help="Only regenerate ornament sets and plaque texture.")
    parser.add_argument("--include-bases", action="store_true", help="Also overwrite base material maps with procedural fallbacks.")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    generate_ornaments()

    has_cc0 = (OUT / "cc0-materials-manifest.json").is_file()
    if args.include_bases or (not args.ornaments_only and not has_cc0):
        generate_fallback_bases()

    manifest = {
        "generator": "generate_ornament_textures.py",
        "seed": 20261210,
        "source": "Original analytic geometry and seeded noise; hybrid CC0 micro-detail when present",
        "license": "CC0-1.0",
        "normal_convention": "OpenGL +Y",
        "resolution": [N, N],
        "files": sorted(p.name for p in OUT.glob("*.png")),
    }
    (OUT / "procedural-materials.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Generated ornament maps ({len(manifest['files'])} total PNGs in {OUT})")
    generate_plaque_texture()


if __name__ == "__main__":
    main()
