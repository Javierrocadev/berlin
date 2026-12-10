"""
Phase 1 Automated Reference Analysis & Metric Calibration Script
Alte Nationalgalerie — Gustave Courbet, Die Welle (Inv. A I 967)

Performs:
1. Reference inventory -> references/manifest.json
2. Panorama vs multi-view parallax test (SIFT + RANSAC Homography vs Fundamental Matrix)
3. Line segment & vanishing point detection (OpenCV LSD)
4. Metric scale calibration from official artwork size (1.440 m x 1.120 m)
5. Perspective rectification of Die Welle from c92e25ef-9e33-4104-8939-907f42412adc.webp
6. Diagnostic visualization overlays in reconstruction/validation/
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ExifTags

ROOT = Path(__file__).resolve().parents[2]
REF_DIR = ROOT / "references"
CALIB_DIR = ROOT / "reconstruction" / "camera-calibration"
VALID_DIR = ROOT / "reconstruction" / "validation"
ARTWORK_DIR = ROOT / "public" / "artworks"

# Official Staatliche Museen zu Berlin catalog dimensions (Inv. A I 967)
ARTWORK_WIDTH_M = 1.440
ARTWORK_HEIGHT_M = 1.120


def load_image_bgr(path: Path) -> np.ndarray:
    """Load any PNG/WEBP image safely on Windows paths via Pillow -> BGR uint8."""
    with Image.open(path) as im:
        rgb = im.convert("RGB")
        arr = np.array(rgb, dtype=np.uint8)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def save_image_bgr(path: Path, img_bgr: np.ndarray) -> None:
    """Save BGR uint8 image safely via Pillow."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
    Image.fromarray(rgb).save(path)


def read_exif_summary(path: Path) -> dict[str, Any]:
    """Extract basic EXIF fields if present without inventing missing camera lens data."""
    summary: dict[str, Any] = {"has_exif": False, "tags": {}}
    try:
        with Image.open(path) as im:
            exif = im.getexif()
            if exif and len(exif) > 0:
                summary["has_exif"] = True
                for tag_id, val in exif.items():
                    name = ExifTags.TAGS.get(tag_id, str(tag_id))
                    if isinstance(val, bytes):
                        continue
                    summary["tags"][name] = str(val)[:120]
    except Exception as exc:
        summary["error"] = str(exc)
    return summary


def build_manifest() -> dict[str, Any]:
    """Catalog all files inside references/ without moving or deleting anything."""
    notes_map = {
        "38dac1da-44ac-4699-b890-8ccf482021b5.webp": "Isolated 4-legged wooden museum bench on black background",
        "3a4de3c3-d31d-470c-a001-62b693ce3531.webp": "Isolated 3-bay horizontal-louvered under-window radiator grille on black",
        "60a5a9f5-0d67-49ce-9589-a0c4ed508ebf.webp": "Cleaned empty-room material & color palette plate (simplified rectangular room, not true apse topology)",
        "c92e25ef-9e33-4104-8939-907f42412adc.webp": "Oblique view of Die Welle in carved gilded frame on black background",
        "Captura de pantalla 2026-12-09 233903.png": "Virtual tour slice: window jamb + left edge of Panel L1 and Die Welle",
        "Captura de pantalla 2026-12-09 233927.png": "Virtual tour slice: window jamb + upper Panel L1, cornice, cove vault, top of Die Welle",
        "Captura de pantalla 2026-12-09 233945.png": "Virtual tour view: window jamb, upper Panel L1, Doorway 1 teal vestibule, Panel L2",
        "Captura de pantalla 2026-12-09 233957.png": "Virtual tour upward ceiling view: window bay + flanking cornices + diamond coffered vault",
        "Captura de pantalla 2026-12-09 234010.png": "Virtual tour upward ceiling view: Doorway 2 architrave, right frieze/cornice, window bay",
        "Captura de pantalla 2026-12-09 234033.png": "Virtual tour wide view toward apse: Die Welle on Panel L1, Doorway 1 (teal vestibule), apse & floor",
        "Captura de pantalla 2026-12-09 234104.png": "Virtual tour view toward Window Wall: Doorway 2 (left), 3-bay window + radiator + bench, Die Welle (right)",
        "Captura de pantalla 2026-12-09 234122.png": "Virtual tour zoomed view: Window bay lower radiator + bench + Panel L1 Die Welle oblique",
        "Captura de pantalla 2026-12-09 234135.png": "Virtual tour near-orthogonal view of Panel L1 with Die Welle + Doorway 1 edge",
        "Captura de pantalla 2026-12-09 234146.png": "Virtual tour upward view of diamond-coffered vault meeting white window cornice",
        "Captura de pantalla 2026-12-09 234157.png": "Virtual tour wide apse view: Doorway 1 (left edge), 3-sided apse, Panel R1, Doorway 2 (right edge)",
        "Captura de pantalla 2026-12-09 234213.png": "Virtual tour straight apse view: Left 45 deg, Center, Right 45 deg facets & chamfered floor",
        "Captura de pantalla 2026-12-09 234226.png": "Virtual tour view: Right 45 deg facet + Panel R1 lower dado & floor navigation X marker",
        "Captura de pantalla 2026-12-09 234239.png": "Virtual tour wide view: Panel R1, Doorway 2, Window Wall + bench, edge of Die Welle (right)",
        "Captura de pantalla 2026-12-09 234257.png": "Virtual tour ceiling dome & corner frieze/cornice detail above apse",
        "image_fbe4da.png": "Virtual tour view toward Window Wall: Doorway 2, full window bay, bench, Panel L1, floor",
        "image_fbe574.png": "Virtual tour crop: 3-bay window blinds & top of radiator grille",
        "image_fbe5d8.png": "Virtual tour vertical slice: Doorway edge + window jamb + left edge of Die Welle",
        "image_fbec7b.png": "Virtual tour upward view into window recess soffit & skylight tracks",
    }

    entries = []
    for path in sorted(REF_DIR.iterdir()):
        if not path.is_file() or path.suffix.lower() not in {".png", ".webp", ".jpg", ".jpeg"}:
            continue
        with Image.open(path) as im:
            w, h = im.size
            fmt = im.format
        exif = read_exif_summary(path)
        category = "isolated_asset_plate" if path.suffix.lower() == ".webp" else "virtual_tour_capture"
        entries.append(
            {
                "filename": path.name,
                "relative_path": f"references/{path.name}",
                "format": fmt,
                "width_px": w,
                "height_px": h,
                "aspect_ratio": round(w / h, 4),
                "size_bytes": path.stat().st_size,
                "category": category,
                "has_exif": exif["has_exif"],
                "exif_tags": exif["tags"],
                "notes": notes_map.get(path.name, ""),
            }
        )

    manifest = {
        "project": "Alte Nationalgalerie — Die Welle (Courbet)",
        "total_references": len(entries),
        "artwork_official_anchor": {
            "title": "Die Welle",
            "artist": "Gustave Courbet",
            "date": "1869/1870",
            "inventory_number": "A I 967",
            "institution": "Alte Nationalgalerie, Staatliche Museen zu Berlin",
            "width_m": ARTWORK_WIDTH_M,
            "height_m": ARTWORK_HEIGHT_M,
            "aspect_ratio": round(ARTWORK_WIDTH_M / ARTWORK_HEIGHT_M, 6),
        },
        "files": entries,
    }
    (REF_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    return manifest


def evaluate_pair_parallax(img1_path: Path, img2_path: Path) -> dict[str, Any]:
    """Compare RANSAC Homography vs Fundamental Matrix to distinguish pure-rotation/zoom from 3D baseline."""
    im1 = cv2.cvtColor(load_image_bgr(img1_path), cv2.COLOR_BGR2GRAY)
    im2 = cv2.cvtColor(load_image_bgr(img2_path), cv2.COLOR_BGR2GRAY)

    sift = cv2.SIFT_create(nfeatures=4000)
    kp1, des1 = sift.detectAndCompute(im1, None)
    kp2, des2 = sift.detectAndCompute(im2, None)

    if des1 is None or des2 is None or len(kp1) < 12 or len(kp2) < 12:
        return {
            "img1": img1_path.name,
            "img2": img2_path.name,
            "good_matches": 0,
            "status": "insufficient_features",
        }

    bf = cv2.BFMatcher(cv2.NORM_L2)
    raw = bf.knnMatch(des1, des2, k=2)
    good = []
    for pair in raw:
        if len(pair) == 2 and pair[0].distance < 0.75 * pair[1].distance:
            good.append(pair[0])

    if len(good) < 12:
        return {
            "img1": img1_path.name,
            "img2": img2_path.name,
            "kp1": len(kp1),
            "kp2": len(kp2),
            "good_matches": len(good),
            "status": "too_few_matches_for_sfm",
        }

    pts1 = np.float32([kp1[m.queryIdx].pt for m in good])
    pts2 = np.float32([kp2[m.trainIdx].pt for m in good])

    H, mask_h = cv2.findHomography(pts1, pts2, cv2.RANSAC, 4.0)
    F, mask_f = cv2.findFundamentalMat(pts1, pts2, cv2.FM_RANSAC, 1.5, 0.99)

    inliers_h = int(mask_h.sum()) if mask_h is not None else 0
    inliers_f = int(mask_f.sum()) if mask_f is not None else 0
    ratio_h = inliers_h / len(good)
    ratio_f = inliers_f / len(good)

    mean_h_err = None
    if H is not None and inliers_h > 0:
        proj = cv2.perspectiveTransform(pts1.reshape(-1, 1, 2), H).reshape(-1, 2)
        errs = np.linalg.norm(proj - pts2, axis=1)
        mean_h_err = float(np.median(errs[mask_h.ravel() == 1]))

    # Classification heuristic:
    # - High H ratio (>0.65) and low median H error (<2 px) relative to F -> pure rotation / same pano node / zoom crop
    # - F significantly higher than H or sparse matches -> distinct node with parallax (or planar wall only)
    if ratio_h >= 0.70 and inliers_h >= 25 and (inliers_h / max(1, inliers_f)) >= 0.80:
        classification = "pure_rotation_or_crop_zero_parallax"
    elif ratio_f >= 0.45 and inliers_f >= 25 and ratio_h < 0.55:
        classification = "distinct_camera_positions_with_parallax"
    elif inliers_f < 20:
        classification = "wide_baseline_or_textureless_walls_sfm_unreliable"
    else:
        classification = "mixed_near_planar_or_short_baseline"

    return {
        "img1": img1_path.name,
        "img2": img2_path.name,
        "kp1": len(kp1),
        "kp2": len(kp2),
        "good_matches": len(good),
        "homography_inliers": inliers_h,
        "homography_inlier_ratio": round(ratio_h, 3),
        "homography_median_err_px": round(mean_h_err, 3) if mean_h_err is not None else None,
        "fundamental_inliers": inliers_f,
        "fundamental_inlier_ratio": round(ratio_f, 3),
        "classification": classification,
    }


def analyze_lines_and_vp(img_path: Path, out_name: str) -> dict[str, Any]:
    """Detect architectural line segments with OpenCV LSD, separate verticals vs horizon lines, and draw overlay."""
    bgr = load_image_bgr(img_path)
    h, w = bgr.shape[:2]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    lines, _, _, _ = lsd.detect(gray)

    overlay = bgr.copy()
    min_len = 0.04 * min(w, h)

    verticals = []
    horizontals = []

    if lines is not None:
        for seg in lines.reshape(-1, 4):
            x1, y1, x2, y2 = map(float, seg)
            dx = x2 - x1
            dy = y2 - y1
            length = math.hypot(dx, dy)
            if length < min_len:
                continue
            ang = math.degrees(math.atan2(abs(dy), abs(dx)))  # 90=vertical, 0=horizontal
            if ang >= 76.0:
                verticals.append((x1, y1, x2, y2, length, ang))
                cv2.line(overlay, (int(x1), int(y1)), (int(x2), int(y2)), (255, 220, 0), 2)  # cyan-blue verticals
            elif ang <= 38.0:
                horizontals.append((x1, y1, x2, y2, length, ang))
                cv2.line(overlay, (int(x1), int(y1)), (int(x2), int(y2)), (0, 210, 255), 1)  # yellow-orange horizontals

    # Estimate horizon Y from pairwise intersections of non-parallel horizontal/converging lines
    ys = []
    if len(horizontals) >= 4:
        # Take top 60 longest converging lines
        top_h = sorted(horizontals, key=lambda s: s[4], reverse=True)[:60]
        for i in range(len(top_h)):
            x1, y1, x2, y2, _, _ = top_h[i]
            a1 = y2 - y1
            b1 = x1 - x2
            c1 = a1 * x1 + b1 * y1
            for j in range(i + 1, len(top_h)):
                x3, y3, x4, y4, _, _ = top_h[j]
                a2 = y4 - y3
                b2 = x3 - x4
                det = a1 * b2 - a2 * b1
                if abs(det) < 1e-4:
                    continue
                # Skip nearly parallel lines (< 4 deg)
                ang1 = math.atan2(y2 - y1, x2 - x1)
                ang2 = math.atan2(y4 - y3, x4 - x3)
                d_ang = abs(math.degrees(ang1 - ang2)) % 180.0
                if d_ang < 4.0 or d_ang > 176.0:
                    continue
                c2 = a2 * x3 + b2 * y3
                ix = (b2 * c1 - b1 * c2) / det
                iy = (a1 * c2 - a2 * c1) / det
                if -0.5 * h <= iy <= 1.5 * h and -3.0 * w <= ix <= 4.0 * w:
                    ys.append(iy)

    horizon_y = float(np.median(ys)) if len(ys) >= 5 else None
    if horizon_y is not None and 0 <= horizon_y <= h:
        cv2.line(overlay, (0, int(round(horizon_y))), (w - 1, int(round(horizon_y))), (0, 255, 0), 2)
        cv2.putText(
            overlay,
            f"est horizon y={horizon_y:.1f}px ({horizon_y/h:.2f}H)",
            (12, max(24, int(round(horizon_y)) - 8)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (0, 255, 0),
            2,
        )

    save_image_bgr(VALID_DIR / f"lines_{out_name}.png", overlay)
    return {
        "file": img_path.name,
        "resolution": [w, h],
        "vertical_segments": len(verticals),
        "converging_horizontal_segments": len(horizontals),
        "estimated_horizon_y_px": round(horizon_y, 2) if horizon_y is not None else None,
        "estimated_horizon_norm_y": round(horizon_y / h, 4) if horizon_y is not None else None,
    }


def order_quad_points(pts: np.ndarray) -> np.ndarray:
    """Order 4 points as [TL, TR, BR, BL]."""
    pts = np.asarray(pts, dtype=np.float64).reshape(4, 2)
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    tl = pts[np.argmin(s)]
    br = pts[np.argmax(s)]
    tr = pts[np.argmin(d)]
    bl = pts[np.argmax(d)]
    return np.array([tl, tr, br, bl], dtype=np.float64)


def fit_line_tls(points_xy: np.ndarray) -> tuple[float, float, float]:
    """Fit ax + by + c = 0 (with a^2 + b^2 = 1) via PCA / total least squares."""
    mean = points_xy.mean(axis=0)
    centered = points_xy - mean
    _, _, vt = np.linalg.svd(centered, full_matrices=False)
    normal = vt[-1]
    a, b = float(normal[0]), float(normal[1])
    c = -(a * float(mean[0]) + b * float(mean[1]))
    return a, b, c


def intersect_lines(l1: tuple[float, float, float], l2: tuple[float, float, float]) -> np.ndarray:
    a1, b1, c1 = l1
    a2, b2, c2 = l2
    det = a1 * b2 - a2 * b1
    if abs(det) < 1e-8:
        raise ValueError("Parallel lines cannot intersect")
    x = (b1 * c2 - b2 * c1) / det
    y = (c1 * a2 - c2 * a1) / det
    return np.array([x, y], dtype=np.float64)


def refine_quad_from_mask_boundary(mask: np.ndarray, approx_quad: np.ndarray, band_px: int = 10) -> np.ndarray:
    """Extract contour points of mask near each side of approx_quad, fit TLS lines, and intersect corners."""
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        return approx_quad
    largest = max(contours, key=cv2.contourArea).reshape(-1, 2).astype(np.float64)
    approx_quad = order_quad_points(approx_quad)

    fitted_lines = []
    for idx in range(4):
        p1 = approx_quad[idx]
        p2 = approx_quad[(idx + 1) % 4]
        seg = p2 - p1
        seg_len = float(np.linalg.norm(seg))
        u = seg / max(seg_len, 1e-6)
        n = np.array([-u[1], u[0]])

        rel = largest - p1
        along = rel @ u
        perp = np.abs(rel @ n)
        # Exclude corner regions (10%..90% along edge) so miters/rounded corners don't skew line fit
        sel = (along >= 0.12 * seg_len) & (along <= 0.88 * seg_len) & (perp <= band_px)
        pts = largest[sel]
        if len(pts) < 15:
            # Fallback to exact segment line
            a = p1[1] - p2[1]
            b = p2[0] - p1[0]
            norm = math.hypot(a, b)
            c = -(a * p1[0] + b * p1[1])
            fitted_lines.append((a / norm, b / norm, c / norm))
        else:
            # One RANSAC-style trim to drop outliers > 2.5px
            line = fit_line_tls(pts)
            a, b, c = line
            dists = np.abs(a * pts[:, 0] + b * pts[:, 1] + c)
            inliers = pts[dists <= 2.5]
            if len(inliers) >= 10:
                line = fit_line_tls(inliers)
            fitted_lines.append(line)

    # Corners: top∩left = TL, top∩right = TR, right∩bottom = BR, bottom∩left = BL
    tl = intersect_lines(fitted_lines[0], fitted_lines[3])
    tr = intersect_lines(fitted_lines[0], fitted_lines[1])
    br = intersect_lines(fitted_lines[1], fitted_lines[2])
    bl = intersect_lines(fitted_lines[2], fitted_lines[3])
    return np.array([tl, tr, br, bl], dtype=np.float64)


def detect_die_welle_in_234135(img_path: Path) -> dict[str, Any]:
    """
    Detect Panel L1 terracotta boundary, Die Welle outer gilded frame, and inner canvas corners
    on Captura de pantalla 2026-12-09 234135.png (717x572).
    """
    bgr = load_image_bgr(img_path)
    h, w = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)

    # 1. Terracotta field mask: red-orange hue (0..14 or 168..179), medium-high saturation, high value
    b, g, r = cv2.split(bgr)
    terra_mask = (
        (r.astype(np.int16) - b.astype(np.int16) > 65)
        & (r.astype(np.int16) - g.astype(np.int16) > 45)
        & (r > 130)
        & (g < 130)
        & (b < 110)
    ).astype(np.uint8) * 255
    terra_mask = cv2.morphologyEx(terra_mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))

    # Fill internal hole (painting) to get full Panel L1 quad
    panel_filled = terra_mask.copy()
    contours_p, _ = cv2.findContours(panel_filled, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    main_panel = max(contours_p, key=cv2.contourArea)
    panel_hull_mask = np.zeros_like(terra_mask)
    cv2.drawContours(panel_hull_mask, [main_panel], -1, 255, thickness=cv2.FILLED)

    # Approximate panel quad from minAreaRect / approxPolyDP
    peri = cv2.arcLength(main_panel, True)
    approx_p = cv2.approxPolyDP(main_panel, 0.02 * peri, True)
    if len(approx_p) == 4:
        panel_approx = order_quad_points(approx_p.reshape(4, 2))
    else:
        rect = cv2.minAreaRect(main_panel)
        panel_approx = order_quad_points(cv2.boxPoints(rect))
    panel_corners = refine_quad_from_mask_boundary(panel_hull_mask, panel_approx, band_px=12)

    # 2. Find the painting+frame region as the largest hole inside the filled panel mask
    hole_mask = cv2.bitwise_and(panel_hull_mask, cv2.bitwise_not(terra_mask))
    hole_mask = cv2.morphologyEx(hole_mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    contours_h, _ = cv2.findContours(hole_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    frame_outer_cnt = max(contours_h, key=cv2.contourArea)
    outer_mask = np.zeros_like(terra_mask)
    cv2.drawContours(outer_mask, [frame_outer_cnt], -1, 255, thickness=cv2.FILLED)

    rect_o = cv2.minAreaRect(frame_outer_cnt)
    outer_approx = order_quad_points(cv2.boxPoints(rect_o))
    outer_corners = refine_quad_from_mask_boundary(outer_mask, outer_approx, band_px=10)

    # 3. Inner canvas boundary inside the gilded frame
    # Corridor search strictly within [5.5% .. 18.5%] inward from outer_corners along each edge normal.
    canvas_corners = detect_inner_canvas_corridor(bgr, outer_corners, corridor_min=0.055, corridor_max=0.185)

    # Draw debug image
    vis = bgr.copy()
    cv2.polylines(vis, [panel_corners.astype(np.int32)], True, (255, 255, 0), 2)
    cv2.polylines(vis, [outer_corners.astype(np.int32)], True, (0, 165, 255), 2)
    cv2.polylines(vis, [canvas_corners.astype(np.int32)], True, (0, 255, 0), 2)

    for label, quad, col in [
        ("P", panel_corners, (255, 255, 0)),
        ("F", outer_corners, (0, 165, 255)),
        ("C", canvas_corners, (0, 255, 0)),
    ]:
        for idx, pt in enumerate(quad):
            x, y = int(round(pt[0])), int(round(pt[1]))
            cv2.circle(vis, (x, y), 4, col, -1)
            cv2.putText(vis, f"{label}{idx}", (x + 5, y - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.42, col, 1)

    save_image_bgr(VALID_DIR / "debug_canvas_corners.png", vis)

    return {
        "panel_L1_corners_px": panel_corners.tolist(),
        "frame_outer_corners_px": outer_corners.tolist(),
        "canvas_inner_corners_px": canvas_corners.tolist(),
    }


def detect_inner_canvas_corridor(
    bgr: np.ndarray,
    outer_corners: np.ndarray,
    corridor_min: float = 0.06,
    corridor_max: float = 0.185,
) -> np.ndarray:
    """
    Detect the exact inner canvas boundary inside the gilded frame by scanning strictly
    within the corridor [corridor_min, corridor_max] of each opposing edge span inward
    from outer_corners. At each station along the edge, locates the innermost boundary
    where the painting transitions into the dark rabbet shadow or warm gold inner bevel.
    """
    outer_corners = order_quad_points(outer_corners)
    tl, tr, br, bl = outer_corners
    # Edge spans across the quad
    w_span = 0.5 * (np.linalg.norm(tr - tl) + np.linalg.norm(br - bl))
    h_span = 0.5 * (np.linalg.norm(bl - tl) + np.linalg.norm(br - tr))

    bgr_f = bgr.astype(np.float32)
    b, g, r = cv2.split(bgr_f)
    # Warm gold indicator: strong positive on gold frame; low/negative on dark/cool painting edge
    warm_gold = (r - b) + 0.6 * (r - g)
    gray = 0.299 * r + 0.587 * g + 0.114 * b

    h_img, w_img = gray.shape
    fitted_lines = []

    # Sides: 0=top (TL->TR), 1=right (TR->BR), 2=bottom (BR->BL), 3=left (BL->TL)
    for idx in range(4):
        p1 = outer_corners[idx]
        p2 = outer_corners[(idx + 1) % 4]
        seg = p2 - p1
        seg_len = float(np.linalg.norm(seg))
        u = seg / max(seg_len, 1e-6)
        center = outer_corners.mean(axis=0)
        # Inward normal pointing from outer frame edge toward canvas center
        n_in = np.array([-u[1], u[0]])
        if np.dot(n_in, center - 0.5 * (p1 + p2)) < 0:
            n_in = -n_in

        span = h_span if idx in (0, 2) else w_span
        d_lo = corridor_min * span
        d_hi = corridor_max * span
        steps = max(40, int(round((d_hi - d_lo) * 2.0)))
        depths = np.linspace(d_lo, d_hi, steps)

        # Scan from INSIDE (d_hi) OUTWARD (d_lo) toward the frame
        depths_out = depths[::-1]

        station_pts = []
        for t in np.linspace(0.14, 0.86, 80):
            base = p1 + t * seg
            pts_line = base[None, :] + depths_out[:, None] * n_in[None, :]
            xs = np.clip(np.round(pts_line[:, 0]).astype(int), 0, w_img - 1)
            ys = np.clip(np.round(pts_line[:, 1]).astype(int), 0, h_img - 1)

            g_prof = gray[ys, xs]
            w_prof = warm_gold[ys, xs]
            r_prof = r[ys, xs]
            gn_prof = g[ys, xs]

            # Canvas interior baseline = median of innermost 25% of profile
            q_len = max(5, len(depths_out) // 4)
            base_gray = float(np.median(g_prof[:q_len]))
            base_warm = float(np.median(w_prof[:q_len]))

            # Compute outward perpendicular edge response (magnitude of jump in luminance OR warm gold)
            dg = np.abs(np.convolve(g_prof, [1, 1, 0, -1, -1], mode="same")) / 2.0
            dw = np.convolve(w_prof, [-1, -1, 0, 1, 1], mode="same") / 2.0

            # Mask where pixel clearly entered frame (either warm gold jump or dark rabbet dip before bright gold)
            # Walk from canvas outward: pick the FIRST strong peak in combined score before the outer gold peak
            score = dg + np.maximum(0.0, dw) * 1.15
            # Suppress the extreme ends of the convolution kernel
            score[:3] = 0.0
            score[-3:] = 0.0

            # Mask where pixel clearly entered frame:
            # 1) Direct warm gold entry (r > g + 12 and warm_gold clearly above canvas baseline)
            # 2) Dark rabbet shadow entry (< 85 gray AND followed closely outward by warm gold)
            entered_gold = (w_prof > max(62.0, base_warm + 32.0)) & (r_prof > gn_prof + 11.0) & (r_prof > 85.0)
            dark_dip = g_prof < min(72.0, base_gray - 25.0)
            # Verify dark_dip has warm gold within 25 samples further outward
            gold_ahead = np.zeros_like(dark_dip)
            for k in range(len(dark_dip)):
                if dark_dip[k]:
                    look_hi = min(len(dark_dip), k + 28)
                    if np.any(entered_gold[k + 1 : look_hi]):
                        gold_ahead[k] = True

            hit_indices = np.where(entered_gold | gold_ahead)[0]
            if len(hit_indices) > 0:
                first_hit = int(hit_indices[0])
                # Refine within +-4 samples of first_hit using peak edge score
                win_lo = max(3, first_hit - 4)
                win_hi = min(len(score) - 3, first_hit + 5)
                best_k = win_lo + int(np.argmax(score[win_lo:win_hi]))
            else:
                best_k = int(np.argmax(score))

            station_pts.append(pts_line[best_k])

        pts = np.array(station_pts, dtype=np.float64)
        # Robust RANSAC-style line fit along edge
        best_line = fit_line_tls(pts)
        best_inliers = pts
        rng = np.random.default_rng(42)
        if len(pts) >= 12:
            best_cnt = -1
            for _ in range(150):
                i1, i2 = rng.choice(len(pts), size=2, replace=False)
                dp = pts[i2] - pts[i1]
                norm_dp = float(np.linalg.norm(dp))
                if norm_dp < 1e-3:
                    continue
                a = -dp[1] / norm_dp
                b = dp[0] / norm_dp
                c = -(a * pts[i1, 0] + b * pts[i1, 1])
                dists = np.abs(a * pts[:, 0] + b * pts[:, 1] + c)
                inl = pts[dists <= 2.2]
                if len(inl) > best_cnt:
                    best_cnt = len(inl)
                    best_inliers = inl
            if len(best_inliers) >= 8:
                best_line = fit_line_tls(best_inliers)
        fitted_lines.append(best_line)

    tl_c = intersect_lines(fitted_lines[0], fitted_lines[3])
    tr_c = intersect_lines(fitted_lines[0], fitted_lines[1])
    br_c = intersect_lines(fitted_lines[1], fitted_lines[2])
    bl_c = intersect_lines(fitted_lines[2], fitted_lines[3])
    return np.array([tl_c, tr_c, br_c, bl_c], dtype=np.float64)


def rectify_die_welle_from_webp(webp_path: Path, out_path: Path) -> dict[str, Any]:
    """
    Detect front outer frame face and inner canvas of Die Welle in the isolated 2336x1752 WebP plate,
    save debug corners, and perspective-warp the inner canvas to orthographic 1440x1120 PNG.
    """
    bgr = load_image_bgr(webp_path)
    b, g, r = cv2.split(bgr)

    # Isolate bright front face (exclude dark side thickness shadow [29,29,27] & black background)
    fg = ((r > 65) | (g > 60)).astype(np.uint8) * 255
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    cnts, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    main_cnt = max(cnts, key=cv2.contourArea)
    fg_mask = np.zeros_like(fg)
    cv2.drawContours(fg_mask, [main_cnt], -1, 255, thickness=cv2.FILLED)

    peri = cv2.arcLength(main_cnt, True)
    approx_o = cv2.approxPolyDP(main_cnt, 0.02 * peri, True)
    if len(approx_o) == 4:
        outer_approx = order_quad_points(approx_o.reshape(4, 2))
    else:
        outer_approx = order_quad_points(cv2.boxPoints(cv2.minAreaRect(main_cnt)))
    outer_corners = refine_quad_from_mask_boundary(fg_mask, outer_approx, band_px=18)

    # Detect inner canvas corners within frame moulding corridor [7% .. 16.8%]
    canvas_corners = detect_inner_canvas_corridor(bgr, outer_corners, corridor_min=0.07, corridor_max=0.168)

    # Save debug visualization
    vis = bgr.copy()
    cv2.polylines(vis, [outer_corners.astype(np.int32)], True, (0, 165, 255), 4)
    cv2.polylines(vis, [canvas_corners.astype(np.int32)], True, (0, 255, 0), 4)
    for idx, pt in enumerate(canvas_corners):
        cv2.circle(vis, (int(round(pt[0])), int(round(pt[1]))), 9, (0, 255, 0), -1)
        cv2.putText(vis, f"C{idx}", (int(pt[0]) + 12, int(pt[1]) - 8), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 255, 0), 2)
    save_image_bgr(VALID_DIR / "debug_webp_canvas_corners.png", vis)

    # Perspective warp to exact 1440x1120 orthographic canvas (inset 0.5% to guarantee zero frame bevel)
    dst_w, dst_h = 1440, 1120
    c_center = canvas_corners.mean(axis=0)
    src_pts = (c_center + (canvas_corners - c_center) * 0.992).astype(np.float32)
    dst_pts = np.array([[0, 0], [dst_w - 1, 0], [dst_w - 1, dst_h - 1], [0, dst_h - 1]], dtype=np.float32)
    M = cv2.getPerspectiveTransform(src_pts, dst_pts)
    rectified = cv2.warpPerspective(bgr, M, (dst_w, dst_h), flags=cv2.INTER_LANCZOS4)
    save_image_bgr(out_path, rectified)

    return {
        "webp_outer_frame_corners_px": outer_corners.tolist(),
        "webp_canvas_inner_corners_px": canvas_corners.tolist(),
        "rectified_output": str(out_path.relative_to(ROOT)).replace("\\", "/"),
        "rectified_resolution": [dst_w, dst_h],
    }


def generate_left_wall_orthophoto(det_234135: dict[str, Any]) -> None:
    """
    Warp 234033.png (wide panorama node shared with 234135.png) onto Panel L1 metric plane
    so floor, dado, frieze, cornice, and Doorway 1 can be read directly on a 0.5 m grid.
    """
    im_234135 = load_image_bgr(REF_DIR / "Captura de pantalla 2026-12-09 234135.png")
    im_234033 = load_image_bgr(REF_DIR / "Captura de pantalla 2026-12-09 234033.png")

    sift = cv2.SIFT_create(nfeatures=4000)
    kp1, des1 = sift.detectAndCompute(cv2.cvtColor(im_234033, cv2.COLOR_BGR2GRAY), None)
    kp2, des2 = sift.detectAndCompute(cv2.cvtColor(im_234135, cv2.COLOR_BGR2GRAY), None)
    bf = cv2.BFMatcher(cv2.NORM_L2)
    good = [m for m, n in bf.knnMatch(des1, des2, k=2) if m.distance < 0.75 * n.distance]
    pts_033 = np.float32([kp1[m.queryIdx].pt for m in good])
    pts_135 = np.float32([kp2[m.trainIdx].pt for m in good])
    H_033_to_135, _ = cv2.findHomography(pts_033, pts_135, cv2.RANSAC, 3.0)

    canvas_px = np.array(det_234135["canvas_inner_corners_px"], dtype=np.float64)
    canvas_m = np.array(
        [[0.0, ARTWORK_HEIGHT_M], [ARTWORK_WIDTH_M, ARTWORK_HEIGHT_M], [ARTWORK_WIDTH_M, 0.0], [0.0, 0.0]],
        dtype=np.float64,
    )
    H_135_to_m, _ = cv2.findHomography(canvas_px, canvas_m)
    H_033_to_m = H_135_to_m @ H_033_to_135

    # Output image: u in [-1.6 .. +5.2] m, z in [-1.6 .. +4.2] m at 150 px/m (origin canvas BL at (0,0))
    px_per_m = 150.0
    u_min, u_max = -1.6, 5.2
    z_min, z_max = -1.6, 4.2
    out_w = int(round((u_max - u_min) * px_per_m))
    out_h = int(round((z_max - z_min) * px_per_m))
    # Map world meters (u, z) -> ortho pixel (px, py) where py=0 is z_max
    M_m_to_px = np.array(
        [
            [px_per_m, 0.0, -u_min * px_per_m],
            [0.0, -px_per_m, z_max * px_per_m],
            [0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    H_033_to_ortho = M_m_to_px @ H_033_to_m
    ortho = cv2.warpPerspective(im_234033, H_033_to_ortho, (out_w, out_h), flags=cv2.INTER_LINEAR)

    # Draw 0.5 m grid & labels relative to canvas bottom-left (0, 0)
    for u_val in np.arange(-1.5, 5.1, 0.5):
        px = int(round((u_val - u_min) * px_per_m))
        col = (0, 255, 255) if abs(u_val) < 1e-6 else (180, 180, 180)
        cv2.line(ortho, (px, 0), (px, out_h - 1), col, 1)
        cv2.putText(ortho, f"u={u_val:.1f}m", (px + 3, out_h - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 255, 255), 1)
    for z_val in np.arange(-1.5, 4.1, 0.5):
        py = int(round((z_max - z_val) * px_per_m))
        col = (0, 255, 255) if abs(z_val) < 1e-6 else (180, 180, 180)
        cv2.line(ortho, (0, py), (out_w - 1, py), col, 1)
        cv2.putText(ortho, f"z={z_val:.1f}m", (8, max(16, py - 4)), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 255, 255), 1)

    save_image_bgr(VALID_DIR / "left_wall_orthophoto_grid.png", ortho)


def compute_wall_measurements(det_234135: dict[str, Any]) -> dict[str, Any]:
    """Map Panel L1 pixels to physical meters via homography anchored on Die Welle (1.440 x 1.120 m)."""
    canvas_px = np.array(det_234135["canvas_inner_corners_px"], dtype=np.float64)
    # World wall coordinates (u along wall from canvas bottom-left, z up from canvas bottom)
    canvas_m = np.array(
        [
            [0.0, ARTWORK_HEIGHT_M],
            [ARTWORK_WIDTH_M, ARTWORK_HEIGHT_M],
            [ARTWORK_WIDTH_M, 0.0],
            [0.0, 0.0],
        ],
        dtype=np.float64,
    )
    H_wall, _ = cv2.findHomography(canvas_px, canvas_m)

    def to_m(pts: np.ndarray) -> np.ndarray:
        return cv2.perspectiveTransform(pts.reshape(-1, 1, 2), H_wall).reshape(-1, 2)

    outer_m = to_m(np.array(det_234135["frame_outer_corners_px"], dtype=np.float64))
    panel_m = to_m(np.array(det_234135["panel_L1_corners_px"], dtype=np.float64))

    # Extract dimensions in meters
    frame_w = float(((outer_m[1, 0] - outer_m[0, 0]) + (outer_m[2, 0] - outer_m[3, 0])) * 0.5)
    frame_h = float(((outer_m[0, 1] - outer_m[3, 1]) + (outer_m[1, 1] - outer_m[2, 1])) * 0.5)
    frame_moulding_x = (frame_w - ARTWORK_WIDTH_M) * 0.5
    frame_moulding_y = (frame_h - ARTWORK_HEIGHT_M) * 0.5

    panel_w = float(((panel_m[1, 0] - panel_m[0, 0]) + (panel_m[2, 0] - panel_m[3, 0])) * 0.5)
    panel_h = float(((panel_m[0, 1] - panel_m[3, 1]) + (panel_m[1, 1] - panel_m[2, 1])) * 0.5)

    panel_left_u = float((panel_m[0, 0] + panel_m[3, 0]) * 0.5)
    panel_bot_z = float((panel_m[2, 1] + panel_m[3, 1]) * 0.5)
    painting_center_u_in_panel = (ARTWORK_WIDTH_M * 0.5) - panel_left_u
    painting_center_ratio = painting_center_u_in_panel / panel_w
    painting_bottom_above_panel_bot = -panel_bot_z

    return {
        "anchor_canvas_width_m": ARTWORK_WIDTH_M,
        "anchor_canvas_height_m": ARTWORK_HEIGHT_M,
        "frame_outer_width_m": round(frame_w, 4),
        "frame_outer_height_m": round(frame_h, 4),
        "frame_moulding_width_m": round((frame_moulding_x + frame_moulding_y) * 0.5, 4),
        "panel_L1_terracotta_width_m": round(panel_w, 4),
        "panel_L1_terracotta_height_m": round(panel_h, 4),
        "painting_center_u_from_panel_left_m": round(painting_center_u_in_panel, 4),
        "painting_center_ratio_in_panel": round(painting_center_ratio, 4),
        "canvas_bottom_above_panel_bottom_m": round(painting_bottom_above_panel_bot, 4),
        "frame_bottom_above_panel_bottom_m": round(painting_bottom_above_panel_bot - frame_moulding_y, 4),
        "raw_outer_m": outer_m.tolist(),
        "raw_panel_m": panel_m.tolist(),
    }


def main() -> None:
    CALIB_DIR.mkdir(parents=True, exist_ok=True)
    VALID_DIR.mkdir(parents=True, exist_ok=True)
    ARTWORK_DIR.mkdir(parents=True, exist_ok=True)

    print("1. Building reference manifest...")
    manifest = build_manifest()
    print(f"   Cataloged {manifest['total_references']} reference files.")

    print("2. Running Panorama vs Multi-View Parallax test...")
    pairs = [
        ("Captura de pantalla 2026-12-09 234033.png", "Captura de pantalla 2026-12-09 234157.png"),
        ("Captura de pantalla 2026-12-09 234157.png", "Captura de pantalla 2026-12-09 234213.png"),
        ("Captura de pantalla 2026-12-09 234213.png", "Captura de pantalla 2026-12-09 234226.png"),
        ("Captura de pantalla 2026-12-09 234226.png", "Captura de pantalla 2026-12-09 234239.png"),
        ("Captura de pantalla 2026-12-09 234104.png", "image_fbe4da.png"),
        ("Captura de pantalla 2026-12-09 234104.png", "Captura de pantalla 2026-12-09 234122.png"),
        ("Captura de pantalla 2026-12-09 234033.png", "Captura de pantalla 2026-12-09 234135.png"),
    ]
    parallax_results = [evaluate_pair_parallax(REF_DIR / a, REF_DIR / b) for a, b in pairs]

    print("3. Detecting architectural lines & vanishing horizon...")
    key_views = [
        ("234033", "Captura de pantalla 2026-12-09 234033.png"),
        ("234104", "Captura de pantalla 2026-12-09 234104.png"),
        ("234135", "Captura de pantalla 2026-12-09 234135.png"),
        ("234157", "Captura de pantalla 2026-12-09 234157.png"),
        ("234213", "Captura de pantalla 2026-12-09 234213.png"),
        ("234239", "Captura de pantalla 2026-12-09 234239.png"),
        ("image_fbe4da", "image_fbe4da.png"),
    ]
    line_results = [analyze_lines_and_vp(REF_DIR / fname, short) for short, fname in key_views]

    print("4. Calibrating metric scale from Die Welle on 234135.png...")
    det_234135 = detect_die_welle_in_234135(REF_DIR / "Captura de pantalla 2026-12-09 234135.png")
    wall_metrics = compute_wall_measurements(det_234135)
    generate_left_wall_orthophoto(det_234135)

    print("5. Rectifying Die Welle canvas from isolated WebP plate...")
    rect_info = rectify_die_welle_from_webp(
        REF_DIR / "c92e25ef-9e33-4104-8939-907f42412adc.webp",
        ARTWORK_DIR / "die-welle-rectified-ref.png",
    )

    report = {
        "parallax_evaluation": parallax_results,
        "line_and_horizon_analysis": line_results,
        "wall_metric_calibration_234135": {
            "detections": det_234135,
            "measurements_m": wall_metrics,
        },
        "artwork_rectification": rect_info,
    }
    out_report = CALIB_DIR / "analysis-report.json"
    out_report.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Done! Report written to {out_report}")
    print("Measured Panel L1 & Frame (meters):", json.dumps(
        {k: v for k, v in wall_metrics.items() if not k.startswith("raw_")}, indent=2
    ))


if __name__ == "__main__":
    main()
