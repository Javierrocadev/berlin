"""
Phase 2 Automated Visual Comparison & Metrics Validator
Alte Nationalgalerie — Gustave Courbet, Die Welle

For each camera in reconstruction/camera-calibration/camera-config.json:
  1. Loads reference capture and blender/renders/blockout/<cam_name>.png
  2. Saves side-by-side comparison sheet -> reconstruction/validation/compare_<cam_name>.png
  3. Saves Canny edge overlay (ref=cyan, render=magenta, overlap=white) -> reconstruction/validation/overlay_<cam_name>.png
  4. Computes edge F1 (within 4px tolerance), grayscale Pearson correlation, and mean RGB / CIELAB Delta-E
  5. Writes reconstruction/validation/validation-metrics.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
CAM_CFG_PATH = ROOT / "reconstruction" / "camera-calibration" / "camera-config.json"
RENDER_DIR = ROOT / "blender" / "renders" / "blockout"
VALID_DIR = ROOT / "reconstruction" / "validation"


def load_bgr(path: Path) -> np.ndarray:
    with Image.open(path) as im:
        rgb = im.convert("RGB")
        arr = np.array(rgb, dtype=np.uint8)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def save_bgr(path: Path, bgr: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    Image.fromarray(rgb).save(path)


def validate_camera(entry: dict[str, Any], render_dir: Path = RENDER_DIR, prefix: str = "") -> dict[str, Any]:
    cname = entry["name"]
    label = prefix.strip("_").upper() if prefix else "BLOCKOUT"
    ref_path = ROOT / entry["reference_file"]
    ren_path = render_dir / f"{cname}.png"

    if not ren_path.exists():
        raise FileNotFoundError(f"Missing blockout render: {ren_path}")

    ref_bgr = load_bgr(ref_path)
    ren_bgr = load_bgr(ren_path)

    # Match render resolution (upscale/resize ref cleanly to render dimensions)
    rh, rw = ren_bgr.shape[:2]
    ref_resized = cv2.resize(ref_bgr, (rw, rh), interpolation=cv2.INTER_AREA if ref_bgr.shape[1] >= rw else cv2.INTER_LINEAR)

    # 1. Side-by-side comparison sheet with header banner
    banner_h = 34
    canvas = np.full((rh + banner_h, rw * 2 + 8, 3), 24, dtype=np.uint8)
    canvas[banner_h:, :rw] = ref_resized
    canvas[banner_h:, rw + 8 :] = ren_bgr
    cv2.putText(canvas, f"REFERENCE: {Path(entry['reference_file']).name}", (10, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (235, 235, 235), 1, cv2.LINE_AA)
    cv2.putText(canvas, f"{label}: {cname} ({rw}x{rh}, {entry['lens_mm']}mm)", (rw + 18, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (130, 225, 255), 1, cv2.LINE_AA)
    save_bgr(VALID_DIR / f"compare_{prefix}{cname}.png", canvas)

    # 2. Canny Edge Overlay (Cyan = Ref, Magenta = Render, White = Overlap)
    ref_gray = cv2.cvtColor(ref_resized, cv2.COLOR_BGR2GRAY)
    ren_gray = cv2.cvtColor(ren_bgr, cv2.COLOR_BGR2GRAY)

    ref_blur = cv2.GaussianBlur(ref_gray, (5, 5), 1.0)
    ren_blur = cv2.GaussianBlur(ren_gray, (5, 5), 1.0)

    e_ref = cv2.Canny(ref_blur, 45, 130) > 0
    e_ren = cv2.Canny(ren_blur, 45, 130) > 0

    # Dilate slightly for readable overlay & 4px tolerance metric
    k3 = np.ones((3, 3), dtype=np.uint8)
    k7 = np.ones((7, 7), dtype=np.uint8)
    e_ref_vis = cv2.dilate(e_ref.astype(np.uint8), k3) > 0
    e_ren_vis = cv2.dilate(e_ren.astype(np.uint8), k3) > 0

    overlay = (ref_resized.astype(np.float32) * 0.35).astype(np.uint8)
    # Cyan in BGR = (255, 255, 0), Magenta in BGR = (255, 0, 255), Overlap = White (255, 255, 255)
    only_ref = e_ref_vis & ~e_ren_vis
    only_ren = e_ren_vis & ~e_ref_vis
    both = e_ref_vis & e_ren_vis
    overlay[only_ref] = (255, 255, 0)
    overlay[only_ren] = (255, 0, 255)
    overlay[both] = (255, 255, 255)
    cv2.putText(
        overlay,
        f"{cname} | Cyan=Ref  Magenta={label.title()}  White=Overlap",
        (12, 24),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.52,
        (245, 245, 245),
        1,
        cv2.LINE_AA,
    )
    save_bgr(VALID_DIR / f"overlay_{prefix}{cname}.png", overlay)

    # 3. Quantitative metrics
    e_ref_tol = cv2.dilate(e_ref.astype(np.uint8), k7) > 0
    e_ren_tol = cv2.dilate(e_ren.astype(np.uint8), k7) > 0
    precision = float((e_ren & e_ref_tol).sum()) / max(1, int(e_ren.sum()))
    recall = float((e_ref & e_ren_tol).sum()) / max(1, int(e_ref.sum()))
    edge_f1 = (2.0 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0

    # Structural correlation on normalized grayscale
    a = ref_gray.astype(np.float64).ravel()
    b = ren_gray.astype(np.float64).ravel()
    a -= a.mean()
    b -= b.mean()
    denom = np.sqrt((a * a).sum() * (b * b).sum())
    pearson_r = float((a * b).sum() / denom) if denom > 1e-9 else 0.0

    # Mean RGB & CIELAB Delta-E
    mean_rgb_diff = float(np.mean(np.abs(ref_resized.astype(np.float32) - ren_bgr.astype(np.float32))))
    ref_lab = cv2.cvtColor(ref_resized, cv2.COLOR_BGR2LAB).astype(np.float32)
    ren_lab = cv2.cvtColor(ren_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    delta_e = float(np.mean(np.linalg.norm(ref_lab - ren_lab, axis=2)))

    return {
        "camera": cname,
        "reference_file": entry["reference_file"],
        "render_file": ren_path.relative_to(ROOT).as_posix() if ren_path.is_relative_to(ROOT) else str(ren_path),
        "compare_sheet": f"reconstruction/validation/compare_{prefix}{cname}.png",
        "edge_overlay": f"reconstruction/validation/overlay_{prefix}{cname}.png",
        "resolution": [rw, rh],
        "edge_precision_4px": round(precision, 4),
        "edge_recall_4px": round(recall, 4),
        "edge_f1_4px": round(edge_f1, 4),
        "grayscale_pearson_r": round(pearson_r, 4),
        "mean_rgb_abs_diff": round(mean_rgb_diff, 2),
        "mean_lab_delta_e": round(delta_e, 2),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render-dir", type=Path, default=RENDER_DIR, help="Render directory (default: blender/renders/blockout)")
    parser.add_argument("--prefix", default="", help="Prefix for comparison and overlay output filenames")
    parser.add_argument("--metrics-out", type=Path, default=VALID_DIR / "validation-metrics.json", help="Metrics JSON output path")
    args = parser.parse_args()
    render_dir = args.render_dir if args.render_dir.is_absolute() else ROOT / args.render_dir
    cam_cfg = json.loads(CAM_CFG_PATH.read_text(encoding="utf-8"))
    VALID_DIR.mkdir(parents=True, exist_ok=True)
    results = []
    for entry in cam_cfg["cameras"]:
        res = validate_camera(entry, render_dir, args.prefix)
        print(
            f"Validated {res['camera']}: F1={res['edge_f1_4px']:.3f}, "
            f"r={res['grayscale_pearson_r']:.3f}, dE={res['mean_lab_delta_e']:.1f}"
        )
        results.append(res)

    summary = {
        "cameras": results,
        "mean_edge_f1_4px": round(float(np.mean([r["edge_f1_4px"] for r in results])), 4),
        "mean_grayscale_pearson_r": round(float(np.mean([r["grayscale_pearson_r"] for r in results])), 4),
        "mean_lab_delta_e": round(float(np.mean([r["mean_lab_delta_e"] for r in results])), 2),
    }
    out_json = args.metrics_out if args.metrics_out.is_absolute() else ROOT / args.metrics_out
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Metrics written to {out_json}")


if __name__ == "__main__":
    main()
