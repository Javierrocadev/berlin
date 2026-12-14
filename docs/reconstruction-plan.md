# Alte Nationalgalerie — Technical Reconstruction Plan (*Die Welle*, Gustave Courbet)

## 1. Local Environment & Hardware Audit

- **OS**: Windows
- **GPU**: NVIDIA GeForce RTX 3050 Laptop GPU (4096 MiB VRAM, driver 610.78)
- **Installed local open-source toolchain**:
  - **Blender 4.5.10 LTS** (`C:\Program Files\Blender Foundation\Blender 4.5\blender.exe`) — headless `bpy` generation, Cycles GPU rendering, and glTF/GLB export.
  - **Python 3.12.10** + project virtual environment (`.venv`) with `opencv-python-headless 5.1.0`, `numpy 2.5.5`, `pillow 13.0.0`, `scipy 1.18.1`.
  - **Node.js v24.22.3 / pnpm 12.8.1** — frontend React + TypeScript + Vite + React Three Fiber runtime (upcoming phases).
- **Zero paid APIs or external runtime dependencies** are used anywhere in the pipeline.

---

## 2. Evaluation of Reconstruction Techniques & Tooling (Section 4)

All 23 input references in `references/` (cataloged in `references/manifest.json`) were analyzed programmatically via `reconstruction/scripts/analyze_references.py`, producing `reconstruction/camera-calibration/analysis-report.json`.

### Quantitative Panorama vs. Multi-View Parallax Findings

Using SIFT feature matching + RANSAC Homography ($H$) vs. Fundamental Matrix ($F$) across 7 overlapping image pairs:

| Image Pair | Good Matches | $H$ Inliers (Ratio) | $H$ Median Err | $F$ Inliers (Ratio) | Classification |
| --- | ---: | ---: | ---: | ---: | --- |
| `234033.png` ↔ `234135.png` | 507 | 390 (0.769) | 0.578 px | 404 (0.797) | Pure rotation / crop (shared panorama node) |
| `234104.png` ↔ `image_fbe4da.png` | 404 | 352 (0.871) | 0.139 px | 355 (0.879) | Pure rotation / crop (shared panorama node) |
| `234213.png` ↔ `234226.png` | 176 | 129 (0.733) | 0.206 px | 133 (0.756) | Pure rotation / crop (shared panorama node) |
| `234226.png` ↔ `234239.png` | 264 | 196 (0.742) | 0.199 px | 205 (0.777) | Pure rotation / crop (shared panorama node) |
| `234033.png` ↔ `234157.png` | 135 | 41 (0.304) | 0.874 px | 60 (0.444) | Mixed near-planar / short baseline |
| `234157.png` ↔ `234213.png` | 98 | 45 (0.459) | 1.447 px | 47 (0.480) | Distinct panorama nodes (real parallax, sparse features) |
| `234104.png` ↔ `234122.png` | 128 | 49 (0.383) | 0.907 px | 69 (0.539) | Distinct panorama nodes (real parallax, sparse features) |

### Technique Selection

1. **Multi-view SfM / MVS Photogrammetry (COLMAP, Meshroom) — Rejected as primary mesh generator**:
   - Four pairs are pure-rotation/zoom crops from Google Arts & Culture panorama nodes (`0.14–0.58 px` planar homography error), which provide zero baseline parallax for triangulation.
   - Even across distinct panorama nodes (`234157` ↔ `234213`), smooth matte terracotta walls and plaster vaults yield sparse keypoints (`98–135` good matches mostly concentrated on picture frames and floor seams), causing dense MVS holes and noisy geometry.
2. **Gaussian Splatting / NeRF — Rejected**:
   - Requires dense multi-view coverage with known camera poses, cannot be edited parametrically in Blender, lacks clean collision surfaces, and bloats web bundle size.
3. **Hybrid Camera Calibration + Parametric Blender (`bpy`) Modeling — Selected**:
   - OpenCV LSD line detection & horizon estimation (`reconstruction/validation/lines_*.png`) + homography rectification anchored on *Die Welle*'s official dimensions yield clean metric measurements.
   - Parametric Blender scripts (`bpy`) driven by `reconstruction/configuration/scene-config.json` generate editable, low-poly, watertight architectural geometry and clean UVs ready for Cycles light baking and React Three Fiber.
   - `fSpy` / Blender MCP remain optional interactive aids; our pipeline reproduces cameras and geometry 100% headlessly via Python and JSON configs (`camera-config.json`, `scene-config.json`).

---

## 3. Verified Room Topology & Metric Scale Calibration

### Official Metric Anchor
- **Artwork**: *Die Welle* (*The Wave*), Gustave Courbet, 1869/1870, oil on canvas
- **Catalog**: Alte Nationalgalerie, Staatliche Museen zu Berlin — Inv. Nr. **A I 967**
- **Dimensions**: **1.440 m wide × 1.120 m tall** (aspect ratio `1.2857`)

### Room Topology (Cross-Checked Across All 19 Virtual-Tour Captures)
- **Do NOT model as a simple box** (`60a5a9f5...webp` is an idealized rectangular material plate; the real cabinet is a **3-sided semi-octagonal apse gallery**):
  - **Window Wall (`Y = 0`)**: full-height recessed white classical plaster surround (`~3.88 m` clear span) housing 3 translucent roller-blind bays (`~1:2:1` width proportions), a 3-bay dark louvered under-window radiator grille (`3a4de3c3...webp`), and a 4-legged wooden museum bench (`38dac1da...webp`).
  - **Left Wall (`-X`, Window → Apse)**: Panel L1 (housing *Die Welle* alone) → Doorway 1 (gilded architrave into visible **teal/turquoise vestibule**) → Panel L2.
  - **Apse (`+Y` end)**: 3 facets at `45°` (`Left 45°`, `Center`, `Right 45°`) with continuous dark-green dado wainscoting, dark-green ornamental frieze, gilded cornice, and wrapping coved vaulted ceiling.
  - **Right Wall (`+X`, Apse → Window)**: long continuous Panel R1 → Doorway 2 (gilded architrave directly adjacent to the white window pilaster, opening into a **dark-green vestibule**).
- **Floor Grid**: `9` alternating terracotta/dark-slate marble checkerboard columns (`0.43 m` pitch) inside a cream border strip and dark outer marble perimeter band, chamfered at `45°` in the apse (`21` full straight rows including `8` full clear of Doorway 1 architrave along Panel L2 + `9th` tile clipped at chamfer + `2` chamfer rows + partial apse row).

### Dimension Classification (`scene-config.json`)

| Element | Dimension | Status | Source / Evidence |
| --- | --- | --- | --- |
| *Die Welle* canvas | `1.440 × 1.120 m` | `verified_catalog` | SMB Inv. `A I 967` |
| *Die Welle* outer gilded frame | `1.777 × 1.484 m` (`~0.175 m` moulding) | `measured_from_anchor` | Wall homography on `234135.png` |
| Panel L1 terracotta field | `3.322 × 2.775 m` | `measured_from_anchor` | Wall homography on `234135.png` |
| *Die Welle* center X on Panel L1 | `1.751 m` from terracotta left (`ratio 0.527`) | `measured_from_anchor` | Wall homography on `234135.png` |
| Dado top elevation (`Z`) | `0.99 m` | `measured_from_anchor` | Left-wall orthophoto (`234033` → `234135`) |
| Terracotta top elevation (`Z`) | `3.765 m` | `measured_from_anchor` | Left-wall orthophoto (`0.99 + 2.775`) |
| Doorway 1 & 2 clear opening | `1.75 × 3.60 m` (`0.18 m` architrave) | `measured_from_anchor` | Left-wall orthophoto + floor tile count (`4 tiles`) |
| Panel L2 width (Doorway 1 → apse) | `3.885 m` (`8` full tiles clear of architrave + `9th` clipped) | `measured_from_anchor` | User high-res Panel L2 floor count |
| Frieze & gilded cornice (`Z`) | Frieze `3.83–4.45 m`, Cornice `4.45–4.77 m` | `measured_from_anchor` | Left-wall orthophoto |
| Floor tile pitch & room size | `0.43 m` pitch, `4.81 × 11.24 m` room | `measured_from_anchor` | `9` tiles across + `8` full clear along Panel L2 (`3.885 m`) |
| Vault flat ceiling elevation (`Z`) | `5.75 m` (`1.02 m` cove inset, `0.98 m` rise) | `estimated` | Visual proportion across `234033`, `233957`, `234157` |
| Bench & radiator depth / seat | Bench `3.52 × 0.52 × 0.44 m`; radiator `1.28 m` H | `estimated` / `measured` | High-res Window floor photo, `image_fbe4da.png`, `38dac1da...webp` |

---

## 4. Asset Provenance & Licensing Log

| Asset | Origin | License / Usage Constraint |
| --- | --- | --- |
| `references/*.png` (19 files) | Google Arts & Culture / museum virtual-tour captures (`©2020 Google` visible on frames) | **Geometric & lighting reference ONLY**. Never shipped as raw wall/floor textures in production web assets. |
| `references/*.webp` (4 files) | User-supplied isolated reference plates | **Reference & blockout calibration**. Legacy `public/artworks/die-welle-rectified-ref.png` (`1440×1120`) retained only for legacy protected source compatibility (`museum.blend`, `scene-config.json`, `build_blockout.py`); live web and exported GLBs use the official SMB reproduction below. |
| `references/die-welle-smb-4465309.AI967_001.jpg` & `public/artworks/die-welle-smb.webp` | Official SMB catalog reproduction (`1654 × 1284`), [SMB object 965168](https://search.smb.museum/en/object/obj-965168) / [digital asset 4465309](https://id.smb.museum/digital-asset/4465309) | **Public Domain Mark 1.0**. Credit: Staatliche Museen zu Berlin, Alte Nationalgalerie / Jörg P. Anders. Used for both the entrance loader (`die-welle-smb.webp`) and `DieWelle_Canvas` in `museum.glb` / `museum-high.glb`. |
| Room geometry, materials & procedural patterns | Authored parametrically in `reconstruction/scripts/` + Blender procedural PBR | Original project source (MIT / project license). |
| Base & metallic/plaster PBR texture maps | `ambientCG` (`Marble014`, `Marble006`, `Marble020`, `PaintedPlaster017`, `Plaster001`, `Metal048A`, `Metal063`) and `Poly Haven` (`american_walnut_veneer`), prepared and color-graded via `reconstruction/scripts/prepare_cc0_materials.py` | **CC0-1.0** (Public Domain Dedication). Full per-asset provenance recorded in `blender/materials/cc0-materials-manifest.json`. |
