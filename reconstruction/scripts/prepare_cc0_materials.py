"""Download CC0-1.0 PBR texture sets and adapt them to the museum room palette.

Run with the project Python environment:
    .\\.venv\\Scripts\\python.exe reconstruction/scripts/prepare_cc0_materials.py

Raw archives are downloaded into a temporary directory and never persisted inside
the repository. Output maps are resized to 1024x1024, checked for seamless
periodicity, graded to the calibrated room palette, and verified for OpenGL +Y
normal encoding.
"""
from __future__ import annotations

import io
import json
import tempfile
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
MATERIALS_DIR = ROOT / "blender/materials"
EXTRA_DIR = MATERIALS_DIR / "extra"
MANIFEST_PATH = MATERIALS_DIR / "cc0-materials-manifest.json"
USER_AGENT = "berlin-museum-builder/1.0"
TARGET_SIZE = 1024


def _fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def _download_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as response:
        return response.read()


def _resize_image(raw_bytes: bytes, mode: str) -> np.ndarray:
    with Image.open(io.BytesIO(raw_bytes)) as img:
        converted = img.convert(mode)
        if converted.size != (TARGET_SIZE, TARGET_SIZE):
            converted = converted.resize((TARGET_SIZE, TARGET_SIZE), Image.Resampling.LANCZOS)
        return np.asarray(converted, dtype=np.float32) / 255.0


def fetch_ambientcg_asset(asset_id: str, temp_dir: Path) -> tuple[dict[str, np.ndarray], str]:
    """Download 1K PNG (or 1K JPG fallback) PBR maps from ambientCG into temp_dir."""
    meta = _fetch_json(f"https://ambientcg.com/api/v2/full_json?id={asset_id}&include=downloadData")
    downloads = (
        meta["foundAssets"][0]
        .get("downloadFolders", {})
        .get("default", {})
        .get("downloadFiletypeCategories", {})
        .get("zip", {})
        .get("downloads", [])
    )
    selected = next((d for d in downloads if d.get("attribute") == "1K-PNG"), None)
    if selected is None:
        selected = next((d for d in downloads if d.get("attribute") == "1K-JPG"), None)
    if selected is None:
        raise RuntimeError(f"No 1K ZIP download found for ambientCG asset {asset_id}")

    zip_url = selected["fullDownloadPath"]
    zip_path = temp_dir / f"{asset_id}.zip"
    zip_path.write_bytes(_download_bytes(zip_url))

    maps: dict[str, np.ndarray] = {}
    role_tokens = {
        "albedo": ("_Color.",),
        "normal": ("_NormalGL.",),
        "roughness": ("_Roughness.",),
        "metallic": ("_Metalness.",),
        "height": ("_Displacement.",),
    }
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.namelist():
            for role, tokens in role_tokens.items():
                if any(tok in member for tok in tokens):
                    mode = "RGB" if role in ("albedo", "normal") else "L"
                    maps[role] = _resize_image(zf.read(member), mode)
    for required in ("albedo", "normal", "roughness"):
        if required not in maps:
            raise RuntimeError(f"Missing {required} map in ambientCG asset {asset_id}: {list(maps)}")
    return maps, zip_url


def fetch_polyhaven_asset(asset_id: str) -> tuple[dict[str, np.ndarray], str]:
    """Download 1K PNG PBR maps from Poly Haven directly into memory."""
    meta = _fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    sources = {
        "albedo": (meta["Diffuse"]["1k"]["png"]["url"], "RGB"),
        "normal": (meta["nor_gl"]["1k"]["png"]["url"], "RGB"),
        "roughness": (meta["Rough"]["1k"]["png"]["url"], "L"),
        "height": (meta["Displacement"]["1k"]["png"]["url"], "L"),
    }
    maps = {role: _resize_image(_download_bytes(url), mode) for role, (url, mode) in sources.items()}
    return maps, f"https://polyhaven.com/a/{asset_id}"


def _luminance(rgb: np.ndarray) -> np.ndarray:
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


def _detrend_low_freq(field: np.ndarray, sigma: float = 48.0, strength: float = 0.70) -> np.ndarray:
    """Suppress broad tiling brightness clouds while keeping fine/medium detail."""
    low = gaussian_filter(field.astype(np.float64), sigma=sigma, mode="wrap")
    return field - strength * (low - float(field.mean()))


def _enforce_periodic_seam(array: np.ndarray, threshold: float = 0.020, width: int = 8) -> np.ndarray:
    """Apply a narrow wrapped cosine blend across edges only if seam error exceeds threshold."""
    arr = array.astype(np.float32, copy=True)
    seam_x = float(np.abs(arr[:, 0] - arr[:, -1]).mean())
    seam_y = float(np.abs(arr[0, :] - arr[-1, :]).mean())
    if seam_x > threshold:
        weights = 0.5 * (1.0 - np.cos(np.linspace(0.0, np.pi * 0.5, width, dtype=np.float32)))
        if arr.ndim == 3:
            weights = weights[None, :, None]
        else:
            weights = weights[None, :]
        left = arr[:, :width].copy()
        right = arr[:, -width:].copy()
        mid = 0.5 * (left[:, ::-1] + right)
        arr[:, :width] = weights * left + (1.0 - weights) * mid[:, ::-1]
        arr[:, -width:] = weights[:, ::-1] * right + (1.0 - weights[:, ::-1]) * mid
    if seam_y > threshold:
        weights = 0.5 * (1.0 - np.cos(np.linspace(0.0, np.pi * 0.5, width, dtype=np.float32)))
        if arr.ndim == 3:
            weights = weights[:, None, None]
        else:
            weights = weights[:, None]
        top = arr[:width, :].copy()
        bottom = arr[-width:, :].copy()
        mid = 0.5 * (top[::-1, :] + bottom)
        arr[:width, :] = weights * top + (1.0 - weights) * mid[::-1, :]
        arr[-width:, :] = weights[::-1, :] * bottom + (1.0 - weights[::-1, :]) * mid
    return arr


def _normalize_normal(normal_rgb: np.ndarray, strength: float) -> np.ndarray:
    """Scale tangent XY perturbation relative to +Z, enforce unit length, and ensure periodicity."""
    n = normal_rgb.astype(np.float32) * 2.0 - 1.0
    n[..., 0] *= strength
    n[..., 1] *= strength
    n[..., 2] = np.maximum(n[..., 2], 0.05)
    n = _enforce_periodic_seam(n, threshold=0.030)
    norm = np.linalg.norm(n, axis=-1, keepdims=True)
    n /= np.maximum(norm, 1e-8)
    return np.clip(n * 0.5 + 0.5, 0.0, 1.0)


def _remap_range(field: np.ndarray, out_min: float, out_max: float, gamma: float = 1.0) -> np.ndarray:
    lo = float(np.percentile(field, 2.0))
    hi = float(np.percentile(field, 98.0))
    span = max(hi - lo, 1e-6)
    t = np.clip((field - lo) / span, 0.0, 1.0) ** gamma
    return np.clip(out_min + t * (out_max - out_min), 0.0, 1.0)


def _grade_plaster(
    maps: dict[str, np.ndarray],
    target_srgb: tuple[float, float, float],
    amp: float,
    rough_range: tuple[float, float],
    normal_strength: float,
    detrend_strength: float = 0.72,
    clip_cracks: bool = False,
) -> dict[str, np.ndarray]:
    lum = _detrend_low_freq(_luminance(maps["albedo"]), sigma=48.0, strength=detrend_strength)
    z = (lum - float(lum.mean())) / max(float(lum.std()), 1e-6)
    # Suppress dark hairline cracks on large tiled walls so 1 m repeats never show vertical seams.
    if clip_cracks:
        z = np.clip(z, -1.35, 2.4)
        z -= float(z.mean())
    detail = np.clip(z / 2.6, -1.0, 1.0)[..., None]
    target = np.array(target_srgb, dtype=np.float32)[None, None, :]
    # Blend proportional luminance modulation with subtle tonal lift so darker pigments stay rich.
    albedo = np.clip(target * (1.0 + detail * (amp / max(float(target.mean()), 0.12)) * 0.8) + detail * (amp * 0.2), 0.0, 1.0)
    rough_detrended = _detrend_low_freq(maps["roughness"], sigma=48.0, strength=0.55)
    roughness = _remap_range(rough_detrended, rough_range[0], rough_range[1])
    height_src = maps.get("height")
    height = _remap_range(_detrend_low_freq(height_src if height_src is not None else maps["roughness"], sigma=48.0, strength=0.55), 0.35, 0.65)
    n_strength = normal_strength * (0.75 if clip_cracks else 1.0)
    return {
        "albedo": _enforce_periodic_seam(albedo),
        "normal": _normalize_normal(maps["normal"], n_strength),
        "roughness": _enforce_periodic_seam(roughness),
        "height": _enforce_periodic_seam(height),
    }


def _grade_marble(
    maps: dict[str, np.ndarray],
    target_srgb: tuple[float, float, float],
    dark_offset: tuple[float, float, float],
    vein_offset: tuple[float, float, float],
    rough_range: tuple[float, float],
    normal_strength: float,
    vein_gamma: float = 1.0,
    invert_veins: bool = False,
) -> dict[str, np.ndarray]:
    lum = _luminance(maps["albedo"])
    lo = float(np.percentile(lum, 3.0))
    hi = float(np.percentile(lum, 97.0))
    t = np.clip((lum - lo) / max(hi - lo, 1e-6), 0.0, 1.0)
    if invert_veins:
        t = 1.0 - t
    t = t ** vein_gamma
    # Recenter modulation around the calibrated mean color while exposing natural mineral veins.
    centered = t - float(t.mean())
    base = np.array(target_srgb, dtype=np.float32)[None, None, :]
    dark = np.array(dark_offset, dtype=np.float32)[None, None, :]
    vein = np.array(vein_offset, dtype=np.float32)[None, None, :]
    pos = np.maximum(centered, 0.0)[..., None]
    neg = np.minimum(centered, 0.0)[..., None]
    albedo = np.clip(base + pos * vein * 1.45 + neg * dark * 1.45, 0.0, 1.0)
    roughness = _remap_range(maps["roughness"], rough_range[0], rough_range[1])
    height_src = maps.get("height", maps["roughness"])
    height = _remap_range(height_src, 0.42, 0.58)
    return {
        "albedo": _enforce_periodic_seam(albedo),
        "normal": _normalize_normal(maps["normal"], normal_strength),
        "roughness": _enforce_periodic_seam(roughness),
        "height": _enforce_periodic_seam(height),
    }


def _grade_walnut(
    maps: dict[str, np.ndarray],
    target_srgb: tuple[float, float, float],
    rough_range: tuple[float, float],
    normal_strength: float,
) -> dict[str, np.ndarray]:
    src = np.clip(maps["albedo"], 1e-4, 1.0)
    src_mean = src.mean(axis=(0, 1), keepdims=True)
    target = np.array(target_srgb, dtype=np.float32)[None, None, :]
    # Preserve natural grain contrast around the museum walnut target without crushing shadows.
    graded = target * (0.35 + 0.65 * (src / np.maximum(src_mean, 1e-4)))
    albedo = np.clip(graded, 0.0, 1.0)
    roughness = _remap_range(maps["roughness"], rough_range[0], rough_range[1])
    height_src = maps.get("height", maps["roughness"])
    height = _remap_range(height_src, 0.35, 0.65)
    return {
        "albedo": _enforce_periodic_seam(albedo),
        "normal": _normalize_normal(maps["normal"], normal_strength),
        "roughness": _enforce_periodic_seam(roughness),
        "height": _enforce_periodic_seam(height),
    }


def _grade_metal(
    maps: dict[str, np.ndarray],
    target_srgb: tuple[float, float, float],
    amp: float,
    rough_range: tuple[float, float],
    metal_range: tuple[float, float],
    normal_strength: float,
) -> dict[str, np.ndarray]:
    lum = _detrend_low_freq(_luminance(maps["albedo"]), sigma=64.0, strength=0.45)
    z = (lum - float(lum.mean())) / max(float(lum.std()), 1e-6)
    detail = np.clip(z / 3.0, -1.0, 1.0)[..., None]
    target = np.array(target_srgb, dtype=np.float32)[None, None, :]
    albedo = np.clip(target + detail * amp, 0.0, 1.0)
    roughness = _remap_range(maps["roughness"], rough_range[0], rough_range[1])
    metal_src = maps.get("metallic")
    if metal_src is not None:
        metallic = _remap_range(metal_src, metal_range[0], metal_range[1])
    else:
        metallic = np.full(roughness.shape, 0.5 * (metal_range[0] + metal_range[1]), dtype=np.float32)
    return {
        "albedo": _enforce_periodic_seam(albedo),
        "normal": _normalize_normal(maps["normal"], normal_strength),
        "roughness": _enforce_periodic_seam(roughness),
        "metallic": _enforce_periodic_seam(metallic),
    }


def _save_png(path: Path, array: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    arr_u8 = np.uint8(np.clip(array, 0.0, 1.0) * 255.0 + 0.5)
    Image.fromarray(arr_u8).save(path, optimize=True)


def _write_material_set(directory: Path, stem: str, maps: dict[str, np.ndarray], kinds: tuple[str, ...]) -> list[str]:
    written: list[str] = []
    for kind in kinds:
        out_path = directory / f"{stem}_{kind}.png"
        _save_png(out_path, maps[kind])
        written.append(str(out_path.relative_to(ROOT)).replace("\\", "/"))
    return written


def main() -> None:
    MATERIALS_DIR.mkdir(parents=True, exist_ok=True)
    EXTRA_DIR.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="berlin-cc0-") as tmp:
        tmp_dir = Path(tmp)
        print("Downloading CC0-1.0 PBR sources from ambientCG and Poly Haven...", flush=True)
        sources: dict[str, tuple[dict[str, np.ndarray], str, str]] = {}
        for asset_id in ("Marble014", "Marble006", "Marble020", "PaintedPlaster017", "Plaster001", "Metal048A", "Metal063"):
            maps, url = fetch_ambientcg_asset(asset_id, tmp_dir)
            sources[asset_id] = (maps, "ambientCG", url)
            print(f"  loaded {asset_id}", flush=True)
        walnut_maps, walnut_url = fetch_polyhaven_asset("american_walnut_veneer")
        sources["american_walnut_veneer"] = (walnut_maps, "Poly Haven", walnut_url)
        print("  loaded american_walnut_veneer", flush=True)

    manifest_entries = []

    base_specs = [
        (
            "terracotta_plaster",
            "PaintedPlaster017",
            _grade_plaster(sources["PaintedPlaster017"][0], (0.634, 0.276, 0.185), 0.030, (0.75, 0.89), normal_strength=0.40, clip_cracks=True),
        ),
        (
            "marble_red",
            "Marble014",
            _grade_marble(sources["Marble014"][0], (0.520, 0.285, 0.180), (0.095, 0.065, 0.045), (0.200, 0.155, 0.130), (0.14, 0.28), normal_strength=0.32, vein_gamma=1.45, invert_veins=True),
        ),
        (
            "marble_dark",
            "Marble006",
            _grade_marble(sources["Marble006"][0], (0.160, 0.205, 0.150), (0.070, 0.085, 0.068), (0.175, 0.195, 0.165), (0.15, 0.30), normal_strength=0.32, vein_gamma=1.25),
        ),
        (
            "marble_cream",
            "Marble020",
            _grade_marble(sources["Marble020"][0], (0.700, 0.680, 0.560), (0.130, 0.125, 0.110), (0.105, 0.100, 0.085), (0.16, 0.30), normal_strength=0.30),
        ),
        (
            "walnut",
            "american_walnut_veneer",
            _grade_walnut(sources["american_walnut_veneer"][0], (0.290, 0.170, 0.078), (0.26, 0.44), normal_strength=0.60),
        ),
    ]
    for stem, asset_id, graded in base_specs:
        files = _write_material_set(MATERIALS_DIR, stem, graded, ("albedo", "height", "normal", "roughness"))
        _, provider, url = sources[asset_id]
        manifest_entries.append(
            {
                "material_stem": stem,
                "directory": "blender/materials",
                "source_asset": asset_id,
                "provider": provider,
                "license": "CC0-1.0",
                "source_url": url,
                "files": files,
            }
        )

    extra_specs = [
        (
            "dado_green",
            "PaintedPlaster017",
            _grade_plaster(sources["PaintedPlaster017"][0], (0.151, 0.233, 0.163), 0.018, (0.32, 0.46), normal_strength=0.35, clip_cracks=True),
            ("albedo", "normal", "roughness"),
        ),
        (
            "vestibule_teal",
            "PaintedPlaster017",
            _grade_plaster(sources["PaintedPlaster017"][0], (0.129, 0.343, 0.253), 0.022, (0.66, 0.80), normal_strength=0.35, clip_cracks=True),
            ("albedo", "normal", "roughness"),
        ),
        (
            "white_plaster",
            "Plaster001",
            _grade_plaster(sources["Plaster001"][0], (0.773, 0.773, 0.715), 0.024, (0.68, 0.82), normal_strength=0.40),
            ("albedo", "normal", "roughness"),
        ),
        (
            "bench_cream",
            "Plaster001",
            _grade_plaster(sources["Plaster001"][0], (0.820, 0.791, 0.708), 0.022, (0.44, 0.58), normal_strength=0.35),
            ("albedo", "normal", "roughness"),
        ),
        (
            "gold_patina",
            "Metal048A",
            _grade_metal(sources["Metal048A"][0], (0.722, 0.618, 0.343), 0.055, (0.24, 0.44), (0.82, 0.90), normal_strength=0.35),
            ("albedo", "normal", "roughness", "metallic"),
        ),
        (
            "dark_bronze",
            "Metal063",
            _grade_metal(sources["Metal063"][0], (0.245, 0.220, 0.192), 0.045, (0.36, 0.54), (0.28, 0.40), normal_strength=0.40),
            ("albedo", "normal", "roughness", "metallic"),
        ),
    ]
    for stem, asset_id, graded, kinds in extra_specs:
        files = _write_material_set(EXTRA_DIR, stem, graded, kinds)
        _, provider, url = sources[asset_id]
        manifest_entries.append(
            {
                "material_stem": stem,
                "directory": "blender/materials/extra",
                "source_asset": asset_id,
                "provider": provider,
                "license": "CC0-1.0",
                "source_url": url,
                "files": files,
            }
        )

    manifest = {
        "generator": "prepare_cc0_materials.py",
        "license": "CC0-1.0",
        "normal_convention": "OpenGL +Y",
        "resolution": [TARGET_SIZE, TARGET_SIZE],
        "materials": manifest_entries,
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Wrote CC0 materials and manifest at {MANIFEST_PATH}", flush=True)


if __name__ == "__main__":
    main()
