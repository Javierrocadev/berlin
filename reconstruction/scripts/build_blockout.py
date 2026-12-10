"""
Phase 2 Headless Blender Blockout Generator & Validation Renderer
Alte Nationalgalerie — Gustave Courbet, Die Welle (Inv. A I 967)

Reads ONLY from:
  - reconstruction/configuration/scene-config.json
  - reconstruction/camera-calibration/camera-config.json

Produces:
  - blender/models/museum-blockout.blend
  - public/models/museum-blockout.glb
  - blender/renders/blockout/<cam_name>.png (all 6 calibrated views)
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Iterable

import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[2]
SCENE_CFG_PATH = ROOT / "reconstruction" / "configuration" / "scene-config.json"
CAM_CFG_PATH = ROOT / "reconstruction" / "camera-calibration" / "camera-config.json"
BLEND_OUT = ROOT / "blender" / "models" / "museum-blockout.blend"
GLB_OUT = ROOT / "public" / "models" / "museum-blockout.glb"
RENDER_DIR = ROOT / "blender" / "renders" / "blockout"


def v(cfg_node: dict | float) -> float:
    return float(cfg_node["value"]) if isinstance(cfg_node, dict) else float(cfg_node)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def get_or_create_collection(name: str, parent=None) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj: bpy.types.Object, col: bpy.types.Collection) -> bpy.types.Object:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def make_pbr_material(
    name: str,
    base_color: tuple[float, float, float, float],
    roughness: float = 0.7,
    metallic: float = 0.0,
    specular: float = 0.45,
    emission: tuple[float, float, float, float] | None = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_artwork_material(name: str, img_path: Path) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.35

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(img_path), check_existing=True)
    tex.extension = "CLIP"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def add_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat_idx: int = 0,
) -> list[bmesh.types.BMFace]:
    cx, cy, cz = center
    sx, sy, sz = size
    ret = bmesh.ops.create_cube(bm, size=1.0)
    verts = ret["verts"]
    mat_scale = Matrix.Diagonal((sx, sy, sz, 1.0))
    mat_trans = Matrix.Translation((cx, cy, cz))
    bmesh.ops.transform(bm, matrix=mat_trans @ mat_scale, verts=verts)
    faces = list({f for vt in verts for f in vt.link_faces})
    for f in faces:
        f.material_index = mat_idx
    return faces


def add_poly_prism(
    bm: bmesh.types.BMesh,
    poly_xy: list[tuple[float, float]],
    z0: float,
    z1: float,
    mat_idx: int = 0,
) -> list[bmesh.types.BMFace]:
    """Create a solid prism from a CCW 2D polygon between z0 and z1."""
    if len(poly_xy) < 3:
        return []
    bot_v = [bm.verts.new((x, y, z0)) for x, y in poly_xy]
    top_v = [bm.verts.new((x, y, z1)) for x, y in poly_xy]
    faces = []
    # Top (+Z) and bottom (-Z)
    f_bot = bm.faces.new(list(reversed(bot_v)))
    f_top = bm.faces.new(top_v)
    faces.extend([f_bot, f_top])
    n = len(poly_xy)
    for i in range(n):
        j = (i + 1) % n
        f_side = bm.faces.new([bot_v[i], bot_v[j], top_v[j], top_v[i]])
        faces.append(f_side)
    for f in faces:
        f.material_index = mat_idx
    return faces


def clip_poly_halfplane(
    poly: list[tuple[float, float]],
    a: float,
    b: float,
    c: float,
) -> list[tuple[float, float]]:
    """Sutherland-Hodgman clip polygon to region a*x + b*y + c >= 0."""
    if not poly:
        return []
    out: list[tuple[float, float]] = []
    n = len(poly)
    for i in range(n):
        p1 = poly[i]
        p2 = poly[(i + 1) % n]
        d1 = a * p1[0] + b * p1[1] + c
        d2 = a * p2[0] + b * p2[1] + c
        in1 = d1 >= -1e-7
        in2 = d2 >= -1e-7
        if in1 and in2:
            out.append(p2)
        elif in1 and not in2:
            t = d1 / (d1 - d2)
            out.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
        elif not in1 and in2:
            t = d1 / (d1 - d2)
            out.append((p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])))
            out.append(p2)
    return out


def finalize_bmesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    materials: list[bpy.types.Material],
    col: bpy.types.Collection,
    recalc_outward: bool = True,
) -> bpy.types.Object:
    if recalc_outward:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    for m in materials:
        obj.data.materials.append(m)
    link_obj(obj, col)
    return obj


def build_floor(cfg: dict, mats: dict, col: bpy.types.Collection) -> None:
    room = cfg["room"]
    fl = cfg["floor"]
    hw = v(room["half_width_m"])
    sy = v(room["straight_wall_end_y_m"])
    ay = v(room["apse_center_wall_y_m"])
    ch = ay - sy
    ahw = hw - ch

    T = v(fl["tile_pitch_m"])
    cols = int(v(fl["checkerboard_cols"]))
    y_start = v(fl["checkerboard_start_y_m"])
    y_apse = v(fl["checkerboard_apse_y_m"])
    y_chamfer = v(fl["checkerboard_chamfer_start_y_m"])
    cream_w = v(fl["cream_border_width_m"])
    half_cb = 0.5 * cols * T  # 2.15 m

    # 1. Dark marble outer floor slab covering entire room + window recess + doorway vestibules
    bm_base = bmesh.new()
    room_poly = [(-hw, -0.38), (hw, -0.38), (hw, sy), (ahw, ay), (-ahw, ay), (-hw, sy)]
    add_poly_prism(bm_base, room_poly, -0.04, 0.0, mat_idx=0)
    finalize_bmesh_object("Floor_Dark_Perimeter", bm_base, [mats["marble_dark"]], col)

    # 2. Cream marble border ring (octagonal ring sitting at Z = 0.001 m)
    bm_cream = bmesh.new()
    outer_pts = [
        (-half_cb - cream_w, y_start - cream_w),
        (half_cb + cream_w, y_start - cream_w),
        (half_cb + cream_w, y_chamfer + cream_w * math.tan(math.radians(22.5))),
        (half_cb - (y_apse - y_chamfer) + cream_w * math.tan(math.radians(22.5)), y_apse + cream_w),
        (-(half_cb - (y_apse - y_chamfer) + cream_w * math.tan(math.radians(22.5))), y_apse + cream_w),
        (-half_cb - cream_w, y_chamfer + cream_w * math.tan(math.radians(22.5))),
    ]
    add_poly_prism(bm_cream, outer_pts, 0.0, 0.0012, mat_idx=0)
    finalize_bmesh_object("Floor_Cream_Border", bm_cream, [mats["marble_cream"]], col)

    # 3. Checkerboard tiles clipped cleanly to octagonal inner border (Z = 0.002 m)
    # Clip bounds: x in [-half_cb, half_cb], y in [y_start, y_apse],
    # left chamfer: y - x <= y_chamfer + half_cb -> x - y + (y_chamfer + half_cb) >= 0
    # right chamfer: y + x <= y_chamfer + half_cb -> -x - y + (y_chamfer + half_cb) >= 0
    clip_planes = [
        (1.0, 0.0, half_cb),
        (-1.0, 0.0, half_cb),
        (0.0, 1.0, -y_start),
        (0.0, -1.0, y_apse),
        (1.0, -1.0, y_chamfer + half_cb),
        (-1.0, -1.0, y_chamfer + half_cb),
    ]

    bm_tiles = bmesh.new()
    # Parametric forward stepping from y_start to y_apse (verified 9-col x 7+1 Panel L2 layout)
    n_rows = int(math.ceil((y_apse - y_start) / T))
    y_edges = [y_start + i * T for i in range(n_rows + 1)]

    for r in range(len(y_edges) - 1):
        y0, y1 = y_edges[r], y_edges[r + 1]
        for c in range(cols):
            x0 = -half_cb + c * T
            x1 = x0 + T
            # Small 1.5mm grout gap for crisp tile edges
            g = 0.0015
            poly = [(x0 + g, y0 + g), (x1 - g, y0 + g), (x1 - g, y1 - g), (x0 + g, y1 - g)]
            for a, b, cc in clip_planes:
                poly = clip_poly_halfplane(poly, a, b, cc)
            if len(poly) >= 3:
                # Parity verified from Window & Apse photos:
                # r=0: c=0 & c=8 Dark (1); r=19: c=0 & c=8 Red (0) at 45 deg chamfer bend
                mat_idx = (c + r + 1) % 2
                add_poly_prism(bm_tiles, poly, 0.0012, 0.0024, mat_idx=mat_idx)

    finalize_bmesh_object(
        "Floor_Checkerboard_Tiles",
        bm_tiles,
        [mats["marble_red"], mats["marble_dark"]],
        col,
    )


def build_wall_segment_with_bands(
    bm: bmesh.types.BMesh,
    p_start: tuple[float, float],
    p_end: tuple[float, float],
    cfg: dict,
    mat_map: dict[str, int],
    has_terracotta_panel: bool = True,
    has_cornice: bool = True,
) -> None:
    """
    Build an architectural wall segment along CCW edge p_start -> p_end:
    Baseboard, Dado + top gold rail, Terracotta field + border stiles, Frieze, and stepped Cornice.
    """
    room = cfg["room"]
    el = cfg["elevations"]
    wall_t = v(room["wall_thickness_m"])

    a = Vector((p_start[0], p_start[1], 0.0))
    b = Vector((p_end[0], p_end[1], 0.0))
    seg = b - a
    seg_len = seg.length
    if seg_len < 1e-4:
        return
    u = seg / seg_len
    # Inward normal (pointing into room for CCW perimeter)
    n_in = Vector((-u.y, u.x, 0.0))
    n_out = -n_in

    z_base = v(el["baseboard_height_m"])
    z_dado = v(el["dado_top_z_m"])
    z_terra_top = v(el["terracotta_top_z_m"])
    border_w = v(el["panel_border_width_m"])
    z_frieze_bot = v(el["frieze_bottom_z_m"])
    z_frieze_top = v(el["frieze_top_z_m"])
    z_corn_top = v(el["cornice_top_z_m"])
    corn_proj = v(el["cornice_projection_m"])

    def add_oriented_box(u0: float, u1: float, d_in: float, d_out: float, z0: float, z1: float, m_idx: int) -> None:
        if u1 <= u0 + 1e-4 or z1 <= z0 + 1e-4:
            return
        center = a + u * ((u0 + u1) * 0.5) + n_in * ((d_in - d_out) * 0.5) + Vector((0, 0, (z0 + z1) * 0.5))
        ret = bmesh.ops.create_cube(bm, size=1.0)
        verts = ret["verts"]
        rot = Matrix((
            (u.x, n_in.x, 0.0, 0.0),
            (u.y, n_in.y, 0.0, 0.0),
            (0.0, 0.0, 1.0, 0.0),
            (0.0, 0.0, 0.0, 1.0),
        ))
        scl = Matrix.Diagonal((u1 - u0, d_in + d_out, z1 - z0, 1.0))
        trn = Matrix.Translation(center)
        bmesh.ops.transform(bm, matrix=trn @ rot @ scl, verts=verts)
        for vt in verts:
            for f in vt.link_faces:
                f.material_index = m_idx

    # Structural backing wall across full height up to ceiling_flat_z
    z_ceil = v(el["ceiling_flat_z_m"])
    add_oriented_box(0.0, seg_len, 0.0, wall_t, 0.0, z_ceil + 0.25, mat_map["terracotta"])

    # Baseboard
    add_oriented_box(0.0, seg_len, 0.022, 0.0, 0.0, z_base, mat_map["marble_dark"])

    # Dado wainscoting + thin gold trim rail at dado top
    add_oriented_box(0.0, seg_len, 0.015, 0.0, z_base, z_dado - 0.035, mat_map["dado_green"])
    add_oriented_box(0.0, seg_len, 0.024, 0.0, z_dado - 0.035, z_dado, mat_map["gold"])

    if has_terracotta_panel:
        # Framed terracotta field with vertical/top dark-green & thin gold stiles
        add_oriented_box(0.0, seg_len, 0.008, 0.0, z_dado, z_terra_top, mat_map["dado_green"])
        add_oriented_box(
            border_w * 0.65,
            seg_len - border_w * 0.65,
            0.010,
            0.0,
            z_dado + 0.015,
            z_terra_top - 0.015,
            mat_map["gold"],
        )
        add_oriented_box(
            border_w,
            seg_len - border_w,
            0.012,
            0.0,
            z_dado + border_w * 0.4,
            z_terra_top,
            mat_map["terracotta"],
        )
        # Top border rail separating terracotta from frieze
        add_oriented_box(0.0, seg_len, 0.014, 0.0, z_terra_top, z_frieze_bot, mat_map["gold"])
    else:
        add_oriented_box(0.0, seg_len, 0.010, 0.0, z_dado, z_frieze_bot, mat_map["dado_green"])

    # Upper frieze band
    add_oriented_box(0.0, seg_len, 0.012, 0.0, z_frieze_bot, z_frieze_top, mat_map["frieze_green"])

    # Stepped gilded cornice
    if has_cornice:
        h_c = z_corn_top - z_frieze_top
        add_oriented_box(-0.02, seg_len + 0.02, 0.04, 0.0, z_frieze_top, z_frieze_top + h_c * 0.30, mat_map["gold"])
        add_oriented_box(-0.04, seg_len + 0.04, 0.09, 0.0, z_frieze_top + h_c * 0.30, z_frieze_top + h_c * 0.65, mat_map["gold"])
        add_oriented_box(-0.06, seg_len + 0.06, corn_proj, 0.0, z_frieze_top + h_c * 0.65, z_corn_top, mat_map["gold"])


def build_doorway_portal_and_vestibule(
    bm: bmesh.types.BMesh,
    side: str,
    y_open_start: float,
    y_open_end: float,
    arch_w: float,
    clear_h: float,
    vestibule_cfg: dict,
    cfg: dict,
    mat_map: dict[str, int],
) -> None:
    """Build gilded architrave + deep wall reveals + frieze/cornice header + vestibule room."""
    room = cfg["room"]
    el = cfg["elevations"]
    hw = v(room["half_width_m"])
    wall_t = v(room["wall_thickness_m"])
    z_frieze_bot = v(el["frieze_bottom_z_m"])
    z_frieze_top = v(el["frieze_top_z_m"])
    z_corn_top = v(el["cornice_top_z_m"])
    corn_proj = v(el["cornice_projection_m"])
    z_ceil = v(el["ceiling_flat_z_m"])

    sign_x = -1.0 if side == "left" else 1.0  # wall plane X = sign_x * hw; inward normal = -sign_x
    x_wall = sign_x * hw
    x_out = x_wall + sign_x * wall_t
    in_dir = -sign_x

    # Header wall above doorway opening (from clear_h up to z_ceil)
    y_total_0 = y_open_start - arch_w
    y_total_1 = y_open_end + arch_w
    y_mid = 0.5 * (y_total_0 + y_total_1)
    y_span = y_total_1 - y_total_0

    add_box(bm, (0.5 * (x_wall + x_out), y_mid, 0.5 * (clear_h + z_ceil + 0.25)), (wall_t, y_span, z_ceil + 0.25 - clear_h), mat_map["terracotta"])

    # Frieze & Cornice continuing smoothly above doorway
    add_box(bm, (x_wall + in_dir * 0.006, y_mid, 0.5 * (z_frieze_bot + z_frieze_top)), (0.012, y_span, z_frieze_top - z_frieze_bot), mat_map["frieze_green"])
    h_c = z_corn_top - z_frieze_top
    add_box(bm, (x_wall + in_dir * 0.02, y_mid, z_frieze_top + h_c * 0.15), (0.04, y_span + 0.04, h_c * 0.30), mat_map["gold"])
    add_box(bm, (x_wall + in_dir * 0.045, y_mid, z_frieze_top + h_c * 0.475), (0.09, y_span + 0.08, h_c * 0.35), mat_map["gold"])
    add_box(bm, (x_wall + in_dir * (corn_proj * 0.5), y_mid, z_frieze_top + h_c * 0.825), (corn_proj, y_span + 0.12, h_c * 0.35), mat_map["gold"])

    # Gilded Architrave (Left Jamb, Right Jamb, Top Lintel)
    arch_d = 0.045
    # Two jamb strips spanning full height 0..clear_h+arch_w
    add_box(bm, (x_wall + in_dir * (arch_d * 0.5), y_open_start - arch_w * 0.5, 0.5 * (clear_h + arch_w)), (arch_d, arch_w, clear_h + arch_w), mat_map["gold"])
    add_box(bm, (x_wall + in_dir * (arch_d * 0.5), y_open_end + arch_w * 0.5, 0.5 * (clear_h + arch_w)), (arch_d, arch_w, clear_h + arch_w), mat_map["gold"])
    # Lintel architrave
    add_box(bm, (x_wall + in_dir * (arch_d * 0.5), y_mid, clear_h + arch_w * 0.5), (arch_d, y_open_end - y_open_start, arch_w), mat_map["gold"])

    # Deep doorway reveal panels (dark green / gold trim inside wall thickness)
    reveal_mat = mat_map["dado_green"]
    add_box(bm, (0.5 * (x_wall + x_out), y_open_start - 0.01, clear_h * 0.5), (wall_t, 0.02, clear_h), reveal_mat)
    add_box(bm, (0.5 * (x_wall + x_out), y_open_end + 0.01, clear_h * 0.5), (wall_t, 0.02, clear_h), reveal_mat)
    add_box(bm, (0.5 * (x_wall + x_out), y_mid, clear_h - 0.01), (wall_t, y_open_end - y_open_start, 0.02), reveal_mat)

    # Vestibule room behind doorway
    v_depth = v(vestibule_cfg["depth_x_m"])
    v_width = v(vestibule_cfg["width_y_m"])
    v_h = v(vestibule_cfg["height_z_m"])
    v_mat = mat_map["vestibule_teal"] if vestibule_cfg["wall_color"] == "teal_turquoise" else mat_map["dado_green"]

    x_v_near = x_out
    x_v_far = x_out + sign_x * v_depth
    x_v_mid = 0.5 * (x_v_near + x_v_far)
    vy0 = y_mid - v_width * 0.5
    vy1 = y_mid + v_width * 0.5
    vt = 0.12

    # Back wall, side walls, ceiling of vestibule
    add_box(bm, (x_v_far + sign_x * vt * 0.5, y_mid, v_h * 0.5), (vt, v_width, v_h), v_mat)
    add_box(bm, (x_v_mid, vy0 - vt * 0.5, v_h * 0.5), (v_depth, vt, v_h), v_mat)
    add_box(bm, (x_v_mid, vy1 + vt * 0.5, v_h * 0.5), (v_depth, vt, v_h), v_mat)
    # Near return walls around doorway
    if vy0 < y_open_start:
        add_box(bm, (x_v_near + sign_x * 0.05, 0.5 * (vy0 + y_open_start), v_h * 0.5), (0.10, y_open_start - vy0, v_h), v_mat)
    if vy1 > y_open_end:
        add_box(bm, (x_v_near + sign_x * 0.05, 0.5 * (y_open_end + vy1), v_h * 0.5), (0.10, vy1 - y_open_end, v_h), v_mat)
    # Vestibule ceiling
    add_box(bm, (x_v_mid, y_mid, v_h + 0.06), (v_depth + vt, v_width + 2 * vt, 0.12), mat_map["plaster_ceiling"])

    # Vestibule floor (striped grey-cream / dark marble for teal vestibule, dark marble for right vestibule)
    if vestibule_cfg["wall_color"] == "teal_turquoise":
        n_stripes = 5
        s_len = v_depth / n_stripes
        for i in range(n_stripes):
            sx0 = x_v_near + sign_x * (i * s_len)
            sx1 = x_v_near + sign_x * ((i + 1) * s_len)
            m_s = mat_map["marble_cream"] if i % 2 == 0 else mat_map["marble_dark"]
            add_box(bm, (0.5 * (sx0 + sx1), y_mid, 0.001), (s_len, v_width, 0.004), m_s)
        # Threshold inside doorway reveal
        add_box(bm, (0.5 * (x_wall + x_out), y_mid, 0.0015), (wall_t, y_open_end - y_open_start, 0.003), mat_map["marble_cream"])
    else:
        add_box(bm, (x_v_mid, y_mid, 0.001), (v_depth, v_width, 0.004), mat_map["marble_dark"])
        add_box(bm, (0.5 * (x_wall + x_out), y_mid, 0.0015), (wall_t, y_open_end - y_open_start, 0.003), mat_map["marble_dark"])


def build_walls_and_portals(cfg: dict, mats: dict, col: bpy.types.Collection) -> None:
    room = cfg["room"]
    lw = cfg["left_wall_segments"]
    rw = cfg["right_wall_segments"]
    hw = v(room["half_width_m"])
    sy = v(room["straight_wall_end_y_m"])
    ay = v(room["apse_center_wall_y_m"])
    ch = ay - sy
    ahw = hw - ch

    mat_list = [
        mats["terracotta"],
        mats["dado_green"],
        mats["frieze_green"],
        mats["gold"],
        mats["marble_dark"],
        mats["marble_cream"],
        mats["plaster_ceiling"],
        mats["vestibule_teal"],
    ]
    mat_map = {
        "terracotta": 0,
        "dado_green": 1,
        "frieze_green": 2,
        "gold": 3,
        "marble_dark": 4,
        "marble_cream": 5,
        "plaster_ceiling": 6,
        "vestibule_teal": 7,
    }

    bm = bmesh.new()

    # Right Wall (+X, moving South->North Y=0 -> sy)
    # 1) Window pilaster white return handled by WindowBay; terracotta wall starts past Doorway 2
    d2_y0 = v(rw["doorway_2_y_start_m"])
    d2_y1 = v(rw["doorway_2_y_end_m"])
    d2_arch = v(rw["doorway_2_architrave_width_m"])
    d2_h = v(rw["doorway_2_clear_height_m"])
    r1_y0 = v(rw["panel_R1_y_start_m"])
    r1_y1 = v(rw["panel_R1_y_end_m"])

    # Doorway 2 portal + vestibule
    build_doorway_portal_and_vestibule(bm, "right", d2_y0, d2_y1, d2_arch, d2_h, rw["vestibule_2"], cfg, mat_map)
    # Panel R1 (CCW along +X: y increases)
    build_wall_segment_with_bands(bm, (hw, r1_y0), (hw, r1_y1), cfg, mat_map, has_terracotta_panel=True)

    # 3 Apse facets (CCW)
    build_wall_segment_with_bands(bm, (hw, sy), (ahw, ay), cfg, mat_map, has_terracotta_panel=True)
    build_wall_segment_with_bands(bm, (ahw, ay), (-ahw, ay), cfg, mat_map, has_terracotta_panel=True)
    build_wall_segment_with_bands(bm, (-ahw, ay), (-hw, sy), cfg, mat_map, has_terracotta_panel=True)

    # Left Wall (-X, CCW direction is North->South: Y decreases!)
    l2_y1 = v(lw["panel_L2_y_end_m"])
    l2_y0 = v(lw["panel_L2_y_start_m"])
    d1_y0 = v(lw["doorway_1_y_start_m"])
    d1_y1 = v(lw["doorway_1_y_end_m"])
    d1_arch = v(lw["doorway_1_architrave_width_m"])
    d1_h = v(lw["doorway_1_clear_height_m"])
    l1_y1 = v(lw["panel_L1_y_end_m"])
    l1_y0 = v(lw["panel_L1_y_start_m"])

    build_wall_segment_with_bands(bm, (-hw, l2_y1), (-hw, l2_y0), cfg, mat_map, has_terracotta_panel=True)
    build_doorway_portal_and_vestibule(bm, "left", d1_y0, d1_y1, d1_arch, d1_h, lw["vestibule_1"], cfg, mat_map)
    build_wall_segment_with_bands(bm, (-hw, l1_y1), (-hw, l1_y0), cfg, mat_map, has_terracotta_panel=True)

    finalize_bmesh_object("Walls_And_Portals", bm, mat_list, col)


def build_window_bay(cfg: dict, mats: dict, col: bpy.types.Collection) -> None:
    room = cfg["room"]
    el = cfg["elevations"]
    wb = cfg["window_bay"]
    hw = v(room["half_width_m"])
    wall_t = v(room["wall_thickness_m"])
    pil_w = v(wb["pilaster_face_width_m"])
    clear_w = v(wb["clear_opening_width_m"])
    rec_d = v(wb["recess_depth_y_m"])
    z_open_top = v(wb["opening_top_z_m"])
    z_lintel = v(wb["lintel_top_z_m"])
    z_ceil = v(el["ceiling_flat_z_m"])
    pil_ret_y = v(cfg["left_wall_segments"]["window_pilaster_y_end_m"])

    bm = bmesh.new()
    mat_list = [mats["white_plaster"], mats["blind_backlit"], mats["dark_bronze_mullion"], mats["radiator_dark"]]

    # Left (-X) & Right (+X) white classical pilasters + return jambs up to Y = pil_ret_y (0.38m)
    # Extending back to Y = -rec_d - 0.15
    y_back = -rec_d - 0.15
    # Left (-X) pilaster block
    add_box(bm, (-hw + pil_w * 0.5, 0.5 * (y_back + pil_ret_y), z_lintel * 0.5), (pil_w, pil_ret_y - y_back, z_lintel), mat_idx=0)
    # Right (+X) pilaster block
    add_box(bm, (hw - pil_w * 0.5, 0.5 * (y_back + pil_ret_y), z_lintel * 0.5), (pil_w, pil_ret_y - y_back, z_lintel), mat_idx=0)
    # Extra stepped outer pilaster collar on -X/+X corners & base plinths
    add_box(bm, (-hw - wall_t * 0.5, 0.5 * (y_back + pil_ret_y), z_ceil * 0.5), (wall_t, pil_ret_y - y_back, z_ceil + 0.25), mat_idx=0)
    add_box(bm, (hw + wall_t * 0.5, 0.5 * (y_back + pil_ret_y), z_ceil * 0.5), (wall_t, pil_ret_y - y_back, z_ceil + 0.25), mat_idx=0)

    # White stepped classical window lintel + projecting cornice spanning across the top of the bay
    add_box(bm, (0.0, 0.5 * (y_back + 0.08), 0.5 * (z_open_top + z_lintel)), (2 * hw + 0.1, 0.08 - y_back, z_lintel - z_open_top), mat_idx=0)
    # Projecting classical crown cornice above lintel
    add_box(bm, (0.0, 0.08, z_lintel - 0.10), (clear_w + 2 * pil_w + 0.04, 0.20, 0.16), mat_idx=0)
    add_box(bm, (0.0, 0.11, z_lintel - 0.02), (clear_w + 2 * pil_w + 0.08, 0.26, 0.08), mat_idx=0)

    # Upper ceiling soffit above window recess (from z_open_top to z_ceil)
    add_box(bm, (0.0, -rec_d * 0.5, 0.5 * (z_lintel + z_ceil + 0.25)), (2 * hw, rec_d + 0.2, z_ceil + 0.25 - z_lintel), mat_idx=0)
    # Back closure wall behind blinds
    add_box(bm, (0.0, y_back - 0.05, z_lintel * 0.5), (2 * hw, 0.10, z_lintel), mat_idx=0)

    # 3 translucent backlit roller blind bays + 2 dark vertical mullions
    ratios = wb["blinds"]["bay_ratios"]
    m_w = v(wb["blinds"]["mullion_width_m"])
    z_b0 = v(wb["blinds"]["bottom_z_m"])
    z_b1 = v(wb["blinds"]["top_z_m"])
    total_net = clear_w - 2 * m_w
    x_cursor = -clear_w * 0.5
    for idx, frac in enumerate(ratios):
        bw = total_net * float(frac)
        add_box(bm, (x_cursor + bw * 0.5, -rec_d + 0.02, 0.5 * (z_b0 + z_b1)), (bw, 0.03, z_b1 - z_b0), mat_idx=1)
        x_cursor += bw
        if idx < len(ratios) - 1:
            add_box(bm, (x_cursor + m_w * 0.5, -rec_d + 0.035, 0.5 * (z_b0 + z_b1)), (m_w, 0.06, z_b1 - z_b0 + 0.04), mat_idx=2)
            x_cursor += m_w

    # Horizontal divider bar between radiator and blinds
    add_box(bm, (0.0, -rec_d + 0.08, z_b0 - 0.02), (clear_w, 0.16, 0.04), mat_idx=2)

    # Under-window 3-bay dark louvered radiator enclosure
    rad_h = v(wb["radiator"]["height_z_m"])
    rad_d = v(wb["radiator"]["depth_y_m"])
    rad_y_center = -rec_d + rad_d * 0.5
    add_box(bm, (0.0, rad_y_center, rad_h * 0.5), (clear_w, rad_d, rad_h), mat_idx=3)
    # Horizontal louver slats across the front face of radiator
    slat_z = 0.22
    while slat_z < rad_h - 0.08:
        add_box(bm, (0.0, -rec_d + rad_d + 0.008, slat_z), (clear_w - 0.14, 0.016, 0.014), mat_idx=2)
        slat_z += 0.095
    # Vertical bay stiles on radiator matching mullions
    x_m1 = -clear_w * 0.5 + total_net * float(ratios[0]) + m_w * 0.5
    x_m2 = clear_w * 0.5 - total_net * float(ratios[2]) - m_w * 0.5
    add_box(bm, (x_m1, -rec_d + rad_d + 0.01, rad_h * 0.5), (m_w, 0.02, rad_h), mat_idx=2)
    add_box(bm, (x_m2, -rec_d + rad_d + 0.01, rad_h * 0.5), (m_w, 0.02, rad_h), mat_idx=2)

    finalize_bmesh_object("Window_Bay", bm, mat_list, col)


def build_bench(cfg: dict, mats: dict, col: bpy.types.Collection) -> None:
    bc = cfg["bench"]
    bw = v(bc["width_x_m"])
    bd = v(bc["depth_y_m"])
    seat_top = v(bc["seat_top_z_m"])
    seat_t = v(bc["seat_thickness_m"])
    apron_h = v(bc["apron_height_m"])
    cy = v(bc["center_y_m"])

    bm = bmesh.new()
    mat_list = [mats["bench_walnut"], mats["bench_cream"]]

    # Walnut top seat slab
    add_box(bm, (0.0, cy, seat_top - seat_t * 0.5), (bw, bd, seat_t), mat_idx=0)
    # Cream apron rail beneath seat
    apron_top = seat_top - seat_t
    apron_bot = apron_top - apron_h
    add_box(bm, (0.0, cy, 0.5 * (apron_top + apron_bot)), (bw - 0.08, bd - 0.08, apron_h), mat_idx=1)

    # 4 fluted/stepped cream support legs
    for frac in bc["leg_x_fractions"]:
        lx = float(frac) * bw
        # Upper leg block + slightly flared base foot
        add_box(bm, (lx, cy, apron_bot * 0.5), (0.11, bd - 0.12, apron_bot), mat_idx=1)
        add_box(bm, (lx, cy + 0.01, 0.035), (0.135, bd - 0.08, 0.07), mat_idx=1)

    finalize_bmesh_object("Museum_Bench", bm, mat_list, col)


def build_coved_ceiling(cfg: dict, mats: dict, col: bpy.types.Collection) -> None:
    """Build smooth quarter-ellipse coved plaster ceiling wrapping the entire octagonal room + flat crown."""
    room = cfg["room"]
    el = cfg["elevations"]
    hw = v(room["half_width_m"])
    sy = v(room["straight_wall_end_y_m"])
    ay = v(room["apse_center_wall_y_m"])
    ch = ay - sy
    ahw = hw - ch

    z0 = v(el["cornice_top_z_m"])
    z_top = v(el["ceiling_flat_z_m"])
    cove_inset = v(el["cove_horizontal_inset_m"])
    cove_rise = z_top - z0

    # Room corners CCW in XY
    corners = [
        Vector((-hw, 0.0, 0.0)),
        Vector((hw, 0.0, 0.0)),
        Vector((hw, sy, 0.0)),
        Vector((ahw, ay, 0.0)),
        Vector((-ahw, ay, 0.0)),
        Vector((-hw, sy, 0.0)),
    ]
    n_c = len(corners)
    # Compute inward miter vector at each corner so perpendicular wall offset = 1.0 unit
    miter_dirs: list[Vector] = []
    for i in range(n_c):
        p_prev = corners[(i - 1) % n_c]
        p_curr = corners[i]
        p_next = corners[(i + 1) % n_c]
        t1 = (p_curr - p_prev).normalized()
        t2 = (p_next - p_curr).normalized()
        n1 = Vector((-t1.y, t1.x, 0.0))
        n2 = Vector((-t2.y, t2.x, 0.0))
        bis = (n1 + n2).normalized()
        denom = max(0.25, bis.dot(n1))
        miter_dirs.append(bis / denom)

    n_steps = 10
    bm = bmesh.new()
    rings: list[list[bmesh.types.BMVert]] = []
    for s in range(n_steps + 1):
        theta = (s / n_steps) * (math.pi * 0.5)
        d_in = cove_inset * (1.0 - math.cos(theta))
        dz = cove_rise * math.sin(theta)
        ring = []
        for i in range(n_c):
            pt = corners[i] + miter_dirs[i] * d_in
            ring.append(bm.verts.new((pt.x, pt.y, z0 + dz)))
        rings.append(ring)

    # Connect cove rings with inward/downward normals
    for s in range(n_steps):
        r0 = rings[s]
        r1 = rings[s + 1]
        for i in range(n_c):
            j = (i + 1) % n_c
            # Order vertices so face normal points downward/inward into the room
            f = bm.faces.new([r0[j], r0[i], r1[i], r1[j]])
            f.smooth = True

    # Flat central ceiling cap at top ring (normal pointing straight -Z)
    f_cap = bm.faces.new(list(reversed(rings[-1])))
    f_cap.smooth = False

    # Do NOT blindly call recalc_face_normals on open shell; instead verify dot(normal, interior - center) > 0
    interior_ref = Vector((0.0, sy * 0.5, 1.5))
    for f in bm.faces:
        if f.normal.dot(interior_ref - f.calc_center_median()) < 0:
            f.normal_flip()

    mesh = bpy.data.meshes.new("Ceiling_Coved_Vault")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Ceiling_Coved_Vault", mesh)
    obj.data.materials.append(mats["plaster_ceiling"])
    link_obj(obj, col)


def build_die_welle(cfg: dict, mats: dict, col: bpy.types.Collection) -> None:
    aw = cfg["artwork_die_welle"]
    cw = v(aw["canvas_width_m"])
    ch = v(aw["canvas_height_m"])
    fw = v(aw["frame_outer_width_m"])
    fh = v(aw["frame_outer_height_m"])
    f_depth = v(aw["frame_depth_m"])
    c_recess = v(aw["canvas_recess_m"])
    wall_x = v(aw["wall_x_m"])
    cy = v(aw["center_y_m"])
    cz = v(aw["canvas_center_z_m"])

    # Parent Empty at wall center of artwork
    root_empty = bpy.data.objects.new("DieWelle_Root", None)
    root_empty.location = (wall_x, cy, cz)
    link_obj(root_empty, col)

    # 1. Independent beveled gilded frame mesh (4 mitered/stepped perimeter bars in local YZ, X outward +X)
    bm_f = bmesh.new()
    mw_h = (fw - cw) * 0.5
    mw_v = (fh - ch) * 0.5

    # Outer main moulding profile (4 frame bars)
    # Top bar
    add_box(bm_f, (f_depth * 0.5, 0.0, ch * 0.5 + mw_v * 0.5), (f_depth, fw, mw_v), mat_idx=0)
    # Bottom bar
    add_box(bm_f, (f_depth * 0.5, 0.0, -ch * 0.5 - mw_v * 0.5), (f_depth, fw, mw_v), mat_idx=0)
    # Left bar (-Y in world along Left Wall)
    add_box(bm_f, (f_depth * 0.5, -cw * 0.5 - mw_h * 0.5, 0.0), (f_depth, mw_h, ch), mat_idx=0)
    # Right bar (+Y in world along Left Wall)
    add_box(bm_f, (f_depth * 0.5, cw * 0.5 + mw_h * 0.5, 0.0), (f_depth, mw_h, ch), mat_idx=0)

    # Inner stepped gilded lip (slightly recessed to meet canvas cleanly)
    lip_w = 0.03
    lip_d = f_depth - c_recess
    add_box(bm_f, (lip_d * 0.5, 0.0, ch * 0.5 + lip_w * 0.5), (lip_d, cw + 2 * lip_w, lip_w), mat_idx=0)
    add_box(bm_f, (lip_d * 0.5, 0.0, -ch * 0.5 - lip_w * 0.5), (lip_d, cw + 2 * lip_w, lip_w), mat_idx=0)
    add_box(bm_f, (lip_d * 0.5, -cw * 0.5 - lip_w * 0.5, 0.0), (lip_d, lip_w, ch), mat_idx=0)
    add_box(bm_f, (lip_d * 0.5, cw * 0.5 + lip_w * 0.5, 0.0), (lip_d, lip_w, ch), mat_idx=0)

    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    frame_obj = finalize_bmesh_object("DieWelle_Frame", bm_f, [mats["gold_frame"]], col)
    frame_obj.parent = root_empty

    # 2. Independent Canvas mesh with exact UVs (0..1) mapped to rectified Die Welle PNG
    bm_c = bmesh.new()
    x_canvas = f_depth - c_recess
    # Facing +X into room; left of painting = -Y, right of painting = +Y
    v_bl = bm_c.verts.new((x_canvas, -cw * 0.5, -ch * 0.5))
    v_br = bm_c.verts.new((x_canvas, cw * 0.5, -ch * 0.5))
    v_tr = bm_c.verts.new((x_canvas, cw * 0.5, ch * 0.5))
    v_tl = bm_c.verts.new((x_canvas, -cw * 0.5, ch * 0.5))
    face = bm_c.faces.new([v_bl, v_br, v_tr, v_tl])  # normal points +X into room!
    uv_layer = bm_c.loops.layers.uv.new("UVMap")
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv

    tex_path = ROOT / aw["texture_path"]
    mat_canvas = make_artwork_material("Mat_DieWelle_Canvas", tex_path)
    canvas_obj = finalize_bmesh_object("DieWelle_Canvas", bm_c, [mat_canvas], col, recalc_outward=False)
    canvas_obj.parent = root_empty


def build_lighting(cfg: dict, col: bpy.types.Collection) -> None:
    room = cfg["room"]
    hw = v(room["half_width_m"])
    wall_t = v(room["wall_thickness_m"])
    sy = v(room["straight_wall_end_y_m"])
    clear_w = v(cfg["window_bay"]["clear_opening_width_m"])

    # 1. Primary Window Daylight Area Light (cool-neutral natural sky through blinds)
    l_win = bpy.data.lights.new(name="Light_Window_Daylight", type="AREA")
    l_win.shape = "RECTANGLE"
    l_win.size = clear_w - 0.15
    l_win.size_y = 3.2
    l_win.energy = 480.0
    l_win.color = (0.95, 0.98, 1.0)
    o_win = bpy.data.objects.new("Light_Window_Daylight", l_win)
    o_win.location = (0.0, -0.22, 3.05)
    aim_win = (Vector((0.0, 4.8, 1.75)) - o_win.location).to_track_quat("-Z", "Y")
    o_win.rotation_mode = "QUATERNION"
    o_win.rotation_quaternion = aim_win
    link_obj(o_win, col)

    # 2. Soft Ceiling Skylight / Bounce Fill (keeps apse evenly lit like historic gallery)
    l_ceil = bpy.data.lights.new(name="Light_Ceiling_Fill", type="AREA")
    l_ceil.shape = "RECTANGLE"
    l_ceil.size = 2.6
    l_ceil.size_y = 5.8
    l_ceil.energy = 210.0
    l_ceil.color = (1.0, 0.975, 0.94)
    o_ceil = bpy.data.objects.new("Light_Ceiling_Fill", l_ceil)
    o_ceil.location = (0.0, sy * 0.56, 5.62)
    o_ceil.rotation_mode = "QUATERNION"
    o_ceil.rotation_quaternion = Vector((0.0, 0.0, -1.0)).to_track_quat("-Z", "Y")
    link_obj(o_ceil, col)

    # 3. Gentle apse fill bounce
    l_apse = bpy.data.lights.new(name="Light_Apse_Fill", type="AREA")
    l_apse.shape = "RECTANGLE"
    l_apse.size = 1.8
    l_apse.size_y = 1.8
    l_apse.energy = 85.0
    l_apse.color = (1.0, 0.97, 0.92)
    o_apse = bpy.data.objects.new("Light_Apse_Fill", l_apse)
    o_apse.location = (0.0, sy + 0.20, 5.45)
    o_apse.rotation_mode = "QUATERNION"
    o_apse.rotation_quaternion = Vector((0.0, 0.4, -1.0)).to_track_quat("-Z", "Y")
    link_obj(o_apse, col)

    # 4. Vestibule 1 & Vestibule 2 interior fill lights
    l_v1 = bpy.data.lights.new(name="Light_Vestibule_1", type="AREA")
    l_v1.size = 1.6
    l_v1.energy = 80.0
    l_v1.color = (0.94, 0.98, 1.0)
    o_v1 = bpy.data.objects.new("Light_Vestibule_1", l_v1)
    o_v1.location = (-hw - wall_t - 1.0, 4.88, 4.35)
    o_v1.rotation_mode = "QUATERNION"
    o_v1.rotation_quaternion = Vector((0.0, 0.0, -1.0)).to_track_quat("-Z", "Y")
    link_obj(o_v1, col)

    l_v2 = bpy.data.lights.new(name="Light_Vestibule_2", type="AREA")
    l_v2.size = 1.4
    l_v2.energy = 45.0
    l_v2.color = (0.94, 0.98, 1.0)
    o_v2 = bpy.data.objects.new("Light_Vestibule_2", l_v2)
    o_v2.location = (hw + wall_t + 0.9, 1.43, 4.35)
    o_v2.rotation_mode = "QUATERNION"
    o_v2.rotation_quaternion = Vector((0.0, 0.0, -1.0)).to_track_quat("-Z", "Y")
    link_obj(o_v2, col)

    # Subtle World ambient bounce
    world = bpy.data.worlds.new("Museum_World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.45, 0.46, 0.48, 1.0)
    bg.inputs["Strength"].default_value = 0.22


def setup_cameras(cam_cfg: dict, col: bpy.types.Collection) -> list[tuple[bpy.types.Object, int, int, str]]:
    sensor_w = float(cam_cfg["sensor_width_mm"])
    max_w = int(cam_cfg.get("render_max_width_px", 1280))
    created = []
    for entry in cam_cfg["cameras"]:
        name = entry["name"]
        ref_w, ref_h = entry["reference_resolution"]
        scale = min(1.0, max_w / float(ref_w))
        rw = max(64, int(round(ref_w * scale)))
        rh = max(64, int(round(ref_h * scale)))

        cam_data = bpy.data.cameras.new(name=name)
        cam_data.sensor_width = sensor_w
        cam_data.lens = float(entry["lens_mm"])
        cam_data.clip_start = 0.05
        cam_data.clip_end = 100.0

        cam_obj = bpy.data.objects.new(name, cam_data)
        pos = Vector(entry["position_m"])
        tgt = Vector(entry["target_m"])
        cam_obj.location = pos
        cam_obj.rotation_mode = "QUATERNION"
        cam_obj.rotation_quaternion = (tgt - pos).to_track_quat("-Z", "Y")
        link_obj(cam_obj, col)
        created.append((cam_obj, rw, rh, name))
    return created


def configure_cycles() -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = -0.30

    # Enable RTX GPU (OPTIX -> CUDA -> CPU fallback)
    prefs = bpy.context.preferences.addons["cycles"].preferences
    device_set = False
    for backend in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
            gpu_devs = [d for d in prefs.devices if d.type != "CPU"]
            if gpu_devs:
                for d in prefs.devices:
                    d.use = (d.type != "CPU")
                scene.cycles.device = "GPU"
                print(f"Cycles GPU enabled via {backend}: {[d.name for d in gpu_devs]}")
                device_set = True
                break
        except Exception as exc:
            print(f"Backend {backend} unavailable: {exc}")
    if not device_set:
        scene.cycles.device = "CPU"
        print("Cycles running on CPU fallback.")


def main() -> None:
    scene_cfg = json.loads(SCENE_CFG_PATH.read_text(encoding="utf-8"))
    cam_cfg = json.loads(CAM_CFG_PATH.read_text(encoding="utf-8"))

    clear_scene()

    col_floor = get_or_create_collection("Architecture_Floor")
    col_walls = get_or_create_collection("Architecture_Walls")
    col_ceil = get_or_create_collection("Architecture_Ceiling")
    col_win = get_or_create_collection("Architecture_WindowBay")
    col_bench = get_or_create_collection("Furniture_Bench")
    col_art = get_or_create_collection("Artwork_DieWelle")
    col_lights = get_or_create_collection("Lighting")
    col_cams = get_or_create_collection("Validation_Cameras")

    # Physically coherent matte/satin PBR materials matching measured linear museum palette
    mats = {
        "terracotta": make_pbr_material("Mat_Terracotta_Wall", (0.36, 0.062, 0.028, 1.0), roughness=0.82),
        "dado_green": make_pbr_material("Mat_Dado_DarkGreen", (0.016, 0.034, 0.018, 1.0), roughness=0.50),
        "frieze_green": make_pbr_material("Mat_Frieze_OliveGreen", (0.055, 0.072, 0.038, 1.0), roughness=0.62),
        "gold": make_pbr_material("Mat_Gilded_Moulding", (0.48, 0.34, 0.095, 1.0), roughness=0.34, metallic=0.85),
        "gold_frame": make_pbr_material("Mat_Gilded_Frame", (0.58, 0.41, 0.11, 1.0), roughness=0.30, metallic=0.88),
        "marble_red": make_pbr_material("Mat_Marble_Red", (0.24, 0.065, 0.030, 1.0), roughness=0.25),
        "marble_dark": make_pbr_material("Mat_Marble_DarkSlate", (0.020, 0.030, 0.020, 1.0), roughness=0.24),
        "marble_cream": make_pbr_material("Mat_Marble_Cream", (0.44, 0.42, 0.34, 1.0), roughness=0.28),
        "plaster_ceiling": make_pbr_material("Mat_Ceiling_CreamPlaster", (0.44, 0.42, 0.31, 1.0), roughness=0.85),
        "white_plaster": make_pbr_material("Mat_Window_WhitePlaster", (0.56, 0.56, 0.47, 1.0), roughness=0.74),
        "blind_backlit": make_pbr_material(
            "Mat_Window_Blind",
            (0.76, 0.85, 0.88, 1.0),
            roughness=0.85,
            emission=(0.75, 0.86, 0.90, 1.0),
            emission_strength=1.7,
        ),
        "dark_bronze_mullion": make_pbr_material("Mat_Dark_Bronze", (0.055, 0.045, 0.035, 1.0), roughness=0.42, metallic=0.35),
        "radiator_dark": make_pbr_material("Mat_Radiator_Grille", (0.045, 0.036, 0.028, 1.0), roughness=0.55, metallic=0.25),
        "bench_walnut": make_pbr_material("Mat_Bench_Walnut", (0.085, 0.045, 0.022, 1.0), roughness=0.32),
        "bench_cream": make_pbr_material("Mat_Bench_CreamBase", (0.64, 0.59, 0.46, 1.0), roughness=0.50),
        "vestibule_teal": make_pbr_material("Mat_Vestibule_Teal", (0.015, 0.095, 0.052, 1.0), roughness=0.72),
    }

    build_floor(scene_cfg, mats, col_floor)
    build_walls_and_portals(scene_cfg, mats, col_walls)
    build_window_bay(scene_cfg, mats, col_win)
    build_bench(scene_cfg, mats, col_bench)
    build_coved_ceiling(scene_cfg, mats, col_ceil)
    build_die_welle(scene_cfg, mats, col_art)
    build_lighting(scene_cfg, col_lights)
    cams = setup_cameras(cam_cfg, col_cams)

    configure_cycles()

    # Save editable .blend
    BLEND_OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))
    print(f"Saved editable scene: {BLEND_OUT}")

    # Export GLB
    GLB_OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(GLB_OUT),
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_cameras=False,
    )
    print(f"Exported web blockout GLB: {GLB_OUT} ({GLB_OUT.stat().st_size} bytes)")

    # Render all 6 calibrated cameras
    RENDER_DIR.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "PNG"
    for cam_obj, rw, rh, cname in cams:
        scene.camera = cam_obj
        scene.render.resolution_x = rw
        scene.render.resolution_y = rh
        scene.render.resolution_percentage = 100
        out_img = RENDER_DIR / f"{cname}.png"
        scene.render.filepath = str(out_img)
        print(f"Rendering {cname} ({rw}x{rh}) -> {out_img}")
        bpy.ops.render.render(write_still=True)

    # Extra diagnostic check camera for Panel L2 (8 full + 9th clipped) & 9-tile floor width
    diag_data = bpy.data.cameras.new(name="diag_panel_L2_floor")
    diag_data.sensor_width = 36.0
    diag_data.lens = 19.5
    diag_cam = bpy.data.objects.new("diag_panel_L2_floor", diag_data)
    d_pos = Vector((1.45, 7.80, 2.70))
    d_tgt = Vector((-1.60, 7.90, 0.00))
    diag_cam.location = d_pos
    diag_cam.rotation_mode = "QUATERNION"
    diag_cam.rotation_quaternion = (d_tgt - d_pos).to_track_quat("-Z", "Y")
    link_obj(diag_cam, col_cams)
    scene.camera = diag_cam
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 576
    diag_out = ROOT / "reconstruction" / "validation" / "check_panel_L2_and_apse_floor.png"
    scene.render.filepath = str(diag_out)
    print(f"Rendering diagnostic check -> {diag_out}")
    bpy.ops.render.render(write_still=True)

    print("All blockout renders complete.")


if __name__ == "__main__":
    main()
