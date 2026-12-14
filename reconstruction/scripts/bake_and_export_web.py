"""Consolidate an editable museum copy, bake dual-UV atlases, and export WebP/Draco.

Run: blender --background --python reconstruction/scripts/bake_and_export_web.py
The source museum.blend is never saved by this script. PNG/WebP encoding uses
our project Python environment; temporary float arrays live outside the repo.
"""
from pathlib import Path
import hashlib
import json
import math
import subprocess
import sys
import tempfile
import bpy
import bmesh
from mathutils import Vector
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_blockout as base
BAKES = ROOT / 'blender/bakes'
MATERIALS = ROOT / 'blender/materials'
EXTRA_MATERIALS = MATERIALS / 'extra'
WEB = ROOT / 'public/models'
ATLAS = {
    'floor': (1024, ['Arch_Floor']),
    'walls': (2048, ['Arch_Walls']),
    'ceiling': (1024, ['Arch_Ceiling']),
    'furniture': (1024, ['Arch_Window_Structure', 'Furniture_Bench', 'DieWelle_Mitered_Acanthus_Frame']),
}
EXCLUDED = ['DieWelle_Canvas', 'DieWelle_Museum_Title_Plaque', 'Arch_Window_Blinds', 'Arch_Ornament_Trim']
PROTECTED = ['blender/models/museum.blend', 'blender/models/museum-blockout.blend',
             'public/models/museum-blockout.glb', 'reconstruction/scripts/build_blockout.py',
             'reconstruction/scripts/test_phase3.py', 'reconstruction/configuration/scene-config.json']


def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.hide_set(False)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def join(objects, name):
    select(objects)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    degenerate = [f for f in bm.faces if f.calc_area() < 1e-12]
    if degenerate:
        bmesh.ops.delete(bm, geom=degenerate, context='FACES_ONLY')
    bm.to_mesh(obj.data)
    bm.free()
    # Remove unused slots after joining (the exporter emits only used slots).
    bpy.ops.object.material_slot_remove_unused()
    return obj


def consolidate():
    for name in ('Navigation_Guides', 'Validation_Cameras'):
        col = bpy.data.collections.get(name)
        if col:
            for obj in list(col.all_objects):
                bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.collections.remove(col)
    groups = [('Architecture_Floor', 'Arch_Floor'), ('Architecture_Ceiling', 'Arch_Ceiling'),
              ('Architecture_WindowBay', 'Arch_Window_Structure'), ('Furniture_Bench', 'Furniture_Bench')]
    for collection, name in groups:
        objects = [o for o in bpy.data.collections[collection].all_objects if o.type == 'MESH']
        joined = join(objects, name)
        if name == 'Arch_Floor':
            bm = bmesh.new()
            bm.from_mesh(joined.data)
            bm.normal_update()
            hidden_bottom = [f for f in bm.faces if f.normal.z < -0.9 and f.calc_center_median().z < 0.002]
            if hidden_bottom:
                bmesh.ops.delete(bm, geom=hidden_bottom, context='FACES_ONLY')
            bm.to_mesh(joined.data)
            bm.free()
            joined.data.update()
            assert len(joined.data.polygons) > 200, len(joined.data.polygons)
    wall_candidates = [o for o in bpy.data.collections['Architecture_Walls'].all_objects
                       if o.type == 'MESH' and o.name != 'DieWelle_Museum_Title_Plaque']
    trim_objs = [o for o in wall_candidates if o.name.startswith('Cornice_Dentil') or 'Egg_and_Dart' in o.name]
    wall_objs = [o for o in wall_candidates if o not in set(trim_objs)]
    assert trim_objs and wall_objs
    join(trim_objs, 'Arch_Ornament_Trim')
    join(wall_objs, 'Arch_Walls')
    structure = bpy.data.objects['Arch_Window_Structure']
    select([structure])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    for polygon in structure.data.polygons:
        polygon.select = structure.data.materials[polygon.material_index].name == 'P3_blind_backlit'
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    blinds = next(o for o in bpy.context.selected_objects if o != structure)
    blinds.name = 'Arch_Window_Blinds'
    for obj in (structure, blinds):
        select([obj])
        bpy.ops.object.material_slot_remove_unused()
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            assert obj.data.uv_layers[0].name == 'UVMap', obj.name
    triangles = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects if o.type == 'MESH' for p in o.data.polygons)
    assert triangles <= 60000, triangles
    return triangles


def prepare_atlas(key, names):
    objects = [bpy.data.objects[n] for n in names]
    clones = {}
    for obj in objects:
        for slot in obj.material_slots:
            original = slot.material
            if original.name not in clones:
                mat = original.copy()
                mat.name = original.name + '__' + key
                clones[original.name] = mat
                uv = mat.node_tree.nodes.new('ShaderNodeUVMap')
                uv.uv_map = 'UVMap'
                for node in list(mat.node_tree.nodes):
                    if node.type == 'TEX_IMAGE':
                        mat.node_tree.links.new(uv.outputs['UV'], node.inputs['Vector'])
                for node in mat.node_tree.nodes:
                    if node.type == 'NORMAL_MAP':
                        node.uv_map = 'UVMap'
            slot.material = clones[original.name]
        obj.data.uv_layers.new(name='UVMap_Bake')
        obj.data.uv_layers.active_index = 1
    select(objects)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    if key == 'ceiling':
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.004,
                                 margin_method='FRACTION', area_weight=0.0, correct_aspect=True,
                                 scale_to_bounds=False)
    else:
        bpy.ops.uv.lightmap_pack(PREF_CONTEXT='ALL_FACES', PREF_PACK_IN_ONE=True,
                                 PREF_NEW_UVLAYER=False, PREF_BOX_DIV=48, PREF_MARGIN_DIV=0.12)
    bpy.ops.object.mode_set(mode='OBJECT')
    for obj in objects:
        coords = np.array([loop.uv[:] for loop in obj.data.uv_layers[1].data])
        assert np.isfinite(coords).all() and coords.min() >= -1e-6 and coords.max() <= 1.000001
        for poly in obj.data.polygons:
            uv = coords[list(poly.loop_indices)]
            area = abs(np.dot(uv[:, 0], np.roll(uv[:, 1], 1)) - np.dot(uv[:, 1], np.roll(uv[:, 0], 1))) / 2
            assert area > 1e-14, (obj.name, poly.index, area, poly.area, uv.tolist())
    return objects, list(clones.values())


def target_image(materials, image):
    for mat in materials:
        nodes = mat.node_tree.nodes
        for node in nodes:
            node.select = False
        node = nodes.get('Bake_Target') or nodes.new('ShaderNodeTexImage')
        node.name = 'Bake_Target'
        node.image = image
        node.select = True
        nodes.active = node


def wire_ao(materials, image):
    group = bpy.data.node_groups.get('glTF Material Output')
    if group is None:
        group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        group.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    for mat in materials:
        nt = mat.node_tree
        uv = nt.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'UVMap_Bake'
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        tex.extension = 'EXTEND'
        output = nt.nodes.new('ShaderNodeGroup')
        output.node_tree = group
        nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Color'], output.inputs['Occlusion'])


def save_uint8_image(rgb_uint8, png_path, webp_path=None, quality=90):
    """Persist an oriented uint8 RGB numpy array to PNG and optional WebP via project PIL."""
    with tempfile.TemporaryDirectory(prefix='museum-bake-') as tmp:
        path = Path(tmp) / 'encoded.npy'
        np.save(path, rgb_uint8)
        if webp_path is not None:
            command = "import numpy as np,sys;from PIL import Image;i=Image.fromarray(np.load(sys.argv[1]));i.save(sys.argv[2]);i.save(sys.argv[3],quality=int(sys.argv[4]))"
            args = [str(ROOT / '.venv/Scripts/python.exe'), '-c', command, str(path), str(png_path), str(webp_path), str(quality)]
        else:
            command = "import numpy as np,sys;from PIL import Image;Image.fromarray(np.load(sys.argv[1])).save(sys.argv[2])"
            args = [str(ROOT / '.venv/Scripts/python.exe'), '-c', command, str(path), str(png_path)]
        subprocess.run(args, check=True)


def save_ao_image(image, key, resolution):
    """Extract Cycles float AO pixels, validate non-black interior contrast, and write 8-bit PNG."""
    pixels = np.empty(resolution * resolution * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = np.clip(pixels.reshape(resolution, resolution, 4)[..., :3], 0.0, 1.0)
    assert rgb.mean() >= 0.25 and rgb.max() >= 0.85, (key, float(rgb.mean()), float(rgb.max()))
    out_path = BAKES / f'ao_{key}.png'
    save_uint8_image(np.round(np.flipud(rgb) * 255).astype(np.uint8), out_path)
    return out_path


def encode_lightmap(image, key):
    size = image.size[0]
    pixels = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(size, size, 4)[..., :3]
    intensity = max(1.0, math.ceil(float(np.percentile(rgb, 99.8)) * 4) / 4)
    c = np.clip(rgb / intensity, 0, 1)
    srgb = np.where(c <= .0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - .055)
    save_uint8_image(
        np.round(np.flipud(srgb) * 255).astype(np.uint8),
        BAKES / f'lightmap_{key}.png',
        WEB / f'lightmaps/lightmap_{key}.webp',
        quality=90,
    )
    return intensity


def bake(key, resolution, objects, materials):
    scene = bpy.context.scene
    select(objects)
    image = bpy.data.images.new(f'ao_{key}', width=resolution, height=resolution, alpha=False, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    target_image(materials, image)
    # Use bounded-distance AO via ShaderNodeAmbientOcclusion + Emission so enclosed room walls never black out interior faces.
    ao_restored = []
    for mat in materials:
        nt = mat.node_tree
        out_node = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        surf_socket = out_node.inputs['Surface']
        surf_links = [(l.from_socket, l.to_socket) for l in surf_socket.links]
        for l in list(surf_socket.links):
            nt.links.remove(l)
        ao_node = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao_node.samples = 16
        ao_node.only_local = False
        ao_node.inputs['Distance'].default_value = 0.65
        emit_node = nt.nodes.new('ShaderNodeEmission')
        emit_node.inputs['Strength'].default_value = 1.0
        nt.links.new(ao_node.outputs['AO'], emit_node.inputs['Color'])
        nt.links.new(emit_node.outputs['Emission'], surf_socket)
        ao_restored.append((nt, surf_socket, surf_links, ao_node, emit_node))
    scene.cycles.samples = 48
    try:
        print(f'BAKING AO {key}', flush=True)
        bpy.ops.object.bake(type='EMIT', uv_layer='UVMap_Bake')
        ao_path = save_ao_image(image, key, resolution)
    finally:
        for nt, surf_socket, surf_links, ao_node, emit_node in ao_restored:
            nt.nodes.remove(emit_node)
            nt.nodes.remove(ao_node)
            for src, dst in surf_links:
                nt.links.new(src, dst)
            assert [(l.from_socket, l.to_socket) for l in surf_socket.links] == surf_links
    # Reload the final 8-bit file for deterministic export and lower VRAM use.
    ao = bpy.data.images.load(str(ao_path), check_existing=False)
    ao.name = f'ao_{key}_export'
    ao.colorspace_settings.name = 'Non-Color'
    wire_ao(materials, ao)
    diffuse = bpy.data.images.new(f'irradiance_{key}', width=resolution, height=resolution, alpha=False, float_buffer=True)
    target_image(materials, diffuse)
    restored_metallic = []
    restored_normal = []
    # Bake incoming irradiance without metallic darkening or normal-map double-bump.
    for mat in materials:
        nt = mat.node_tree
        bsdf = nt.nodes.get('Principled BSDF')
        m_sock = bsdf.inputs['Metallic']
        m_links = [(link.from_socket, link.to_socket) for link in m_sock.links]
        restored_metallic.append((nt, m_sock, m_sock.default_value, m_links))
        for link in list(m_sock.links):
            nt.links.remove(link)
        m_sock.default_value = 0
        n_sock = bsdf.inputs['Normal']
        n_links = [(link.from_socket, link.to_socket) for link in n_sock.links]
        restored_normal.append((nt, n_sock, n_links))
        for link in list(n_sock.links):
            nt.links.remove(link)
    scene.cycles.samples = 96
    scene.render.bake.use_pass_direct = True
    scene.render.bake.use_pass_indirect = True
    scene.render.bake.use_pass_color = False
    try:
        print(f'BAKING DIFFUSE {key}', flush=True)
        bpy.ops.object.bake(type='DIFFUSE', uv_layer='UVMap_Bake')
        intensity = encode_lightmap(diffuse, key)
    finally:
        for nt, m_sock, value, links in restored_metallic:
            m_sock.default_value = value
            for source, dest in links:
                nt.links.new(source, dest)
            assert m_sock.default_value == value
            assert [(link.from_socket, link.to_socket) for link in m_sock.links] == links
        for nt, n_sock, links in restored_normal:
            for source, dest in links:
                nt.links.new(source, dest)
            assert [(link.from_socket, link.to_socket) for link in n_sock.links] == links
    for mat in materials:
        mat.node_tree.nodes.remove(mat.node_tree.nodes['Bake_Target'])
    bpy.data.images.remove(image)
    bpy.data.images.remove(diffuse)
    for obj in objects:
        obj.data.uv_layers.active_index = 0
        obj.data.uv_layers[0].active_render = True
    return {'file': f'lightmap_{key}.webp', 'resolution': [resolution, resolution],
            'lightMapIntensity': intensity, 'meshes': [o.name for o in objects],
            'materials': [m.name for m in materials]}


def export(path, quality):
    select([o for o in bpy.context.scene.objects if o.type in ('MESH', 'EMPTY')])
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
        export_image_format='WEBP', export_image_quality=quality,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_apply=True, export_cameras=False, export_lights=False)


def contact_sheet():
    command = """
from pathlib import Path
from PIL import Image,ImageDraw
import sys
root=Path(sys.argv[1]);out=Image.new('RGB',(1280,700),'#202020');d=ImageDraw.Draw(out)
for row,kind in enumerate(('ao','lightmap')):
 for col,key in enumerate(('floor','walls','ceiling','furniture')):
  im=Image.open(root/f'blender/bakes/{kind}_{key}.png').convert('RGB');im.thumbnail((312,312))
  x=col*320;y=row*350;out.paste(im,(x+4,y+30));d.text((x+8,y+8),f'{kind}: {key}',fill='white')
out.save(root/'reconstruction/validation/phase5-bake-preview.png')
"""
    subprocess.run([str(ROOT / '.venv/Scripts/python.exe'), '-c', command, str(ROOT)], check=True)


def _load_image(path: Path, colorspace: str, check_existing: bool = True):
    """Load an image from disk with explicit color space management."""
    image = bpy.data.images.load(str(path), check_existing=check_existing)
    image.colorspace_settings.name = colorspace
    return image


def _wire_pbr(
    mat_name: str,
    albedo_file: str,
    roughness_file: str,
    normal_file: str,
    metallic_file: str | None = None,
    normal_strength: float = 0.5,
) -> None:
    """Attach PBR maps from blender/materials/extra/ to a flat Principled BSDF material."""
    mat = bpy.data.materials.get(mat_name)
    if mat is None or not mat.use_nodes:
        raise RuntimeError(f'Expected node-based material {mat_name}')
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    if bsdf is None:
        raise RuntimeError(f'Missing Principled BSDF on {mat_name}')

    uv = nt.nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'UVMap'

    for filename, socket, colorspace in (
        (albedo_file, 'Base Color', 'sRGB'),
        (roughness_file, 'Roughness', 'Non-Color'),
        *(([(metallic_file, 'Metallic', 'Non-Color')]) if metallic_file else []),
    ):
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = _load_image(EXTRA_MATERIALS / filename, colorspace, check_existing=True)
        tex.extension = 'REPEAT'
        nt.links.new(uv.outputs['UV'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Color'], bsdf.inputs[socket])

    norm_tex = nt.nodes.new('ShaderNodeTexImage')
    norm_tex.image = _load_image(EXTRA_MATERIALS / normal_file, 'Non-Color', check_existing=True)
    norm_tex.extension = 'REPEAT'
    norm_node = nt.nodes.new('ShaderNodeNormalMap')
    norm_node.uv_map = 'UVMap'
    norm_node.inputs['Strength'].default_value = normal_strength
    nt.links.new(uv.outputs['UV'], norm_tex.inputs['Vector'])
    nt.links.new(norm_tex.outputs['Color'], norm_node.inputs['Color'])
    nt.links.new(norm_node.outputs['Normal'], bsdf.inputs['Normal'])


def refresh_and_upgrade_materials() -> None:
    """Reload updated material textures from disk, preserve SMB artwork, and wire extra CC0 PBR maps."""
    for image in bpy.data.images:
        norm_path = image.filepath.replace('\\', '/')
        if '/materials/' in norm_path:
            disk_path = MATERIALS / Path(norm_path).name
            if disk_path.is_file():
                if image.packed_file:
                    image.unpack(method='REMOVE')
                image.filepath = str(disk_path)
                image.reload()
                image.colorspace_settings.name = 'sRGB' if disk_path.stem.endswith('_albedo') else 'Non-Color'
        elif 'plaque_die_welle_albedo.png' in norm_path:
            plaque_path = ROOT / 'blender/textures/plaque_die_welle_albedo.png'
            if plaque_path.is_file():
                if image.packed_file:
                    image.unpack(method='REMOVE')
                image.filepath = str(plaque_path)
                image.reload()
                image.colorspace_settings.name = 'sRGB'

    canvas_mat = bpy.data.materials.get('Mat_DieWelle_Canvas')
    if canvas_mat is None:
        canvas_obj = bpy.data.objects.get('DieWelle_Canvas')
        if canvas_obj and canvas_obj.material_slots:
            canvas_mat = canvas_obj.material_slots[0].material
    if canvas_mat is None or not canvas_mat.use_nodes:
        raise RuntimeError('Missing DieWelle_Canvas material')
    smb_path = ROOT / 'references/die-welle-smb-4465309.AI967_001.jpg'
    if not smb_path.is_file():
        raise FileNotFoundError(f'Missing official SMB artwork: {smb_path}')
    smb_image = _load_image(smb_path, 'sRGB', check_existing=False)
    canvas_tex = next((n for n in canvas_mat.node_tree.nodes if n.type == 'TEX_IMAGE'), None)
    if canvas_tex is None:
        raise RuntimeError('Missing TEX_IMAGE node on DieWelle_Canvas material')
    canvas_tex.image = smb_image
    canvas_tex.extension = 'EXTEND'

    normal_strengths = {
        'P3_terracotta': 0.75,
        'P3_marble_red': 0.65,
        'P3_marble_dark': 0.65,
        'P3_marble_cream': 0.65,
        'P3_plaster_ceiling': 1.35,
        'P3_gold_frame': 1.1,
        'P3_bench_walnut': 0.8,
    }
    for mat_name, strength in normal_strengths.items():
        mat = bpy.data.materials.get(mat_name)
        if mat and mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == 'NORMAL_MAP':
                    node.inputs['Strength'].default_value = strength

    _wire_pbr('P3_dado_green', 'dado_green_albedo.png', 'dado_green_roughness.png', 'dado_green_normal.png', normal_strength=0.45)
    _wire_pbr('P3_vestibule_teal', 'vestibule_teal_albedo.png', 'vestibule_teal_roughness.png', 'dado_green_normal.png', normal_strength=0.45)
    _wire_pbr('P3_white_plaster', 'white_plaster_albedo.png', 'white_plaster_roughness.png', 'white_plaster_normal.png', normal_strength=0.50)
    _wire_pbr('P3_bench_cream', 'bench_cream_albedo.png', 'bench_cream_roughness.png', 'white_plaster_normal.png', normal_strength=0.45)
    _wire_pbr('P3_gold', 'gold_patina_albedo.png', 'gold_patina_roughness.png', 'gold_patina_normal.png', 'gold_patina_metallic.png', normal_strength=0.45)
    _wire_pbr('P3_dark_bronze_mullion', 'dark_bronze_albedo.png', 'dark_bronze_roughness.png', 'dark_bronze_normal.png', 'dark_bronze_metallic.png', normal_strength=0.50)
    _wire_pbr('P3_radiator_dark', 'dark_bronze_albedo.png', 'dark_bronze_roughness.png', 'dark_bronze_normal.png', 'dark_bronze_metallic.png', normal_strength=0.45)


def tune_vestibule_lighting() -> None:
    """Brighten Vestibule 2 evenly across ceiling, walls, and credit plaque without main-room bleed."""
    collection = bpy.data.collections.get('Lighting') or bpy.context.scene.collection

    def configure_area(name: str, location, aim, size_x: float, size_y: float, spread_deg: float, energy: float, color) -> None:
        obj = bpy.data.objects.get(name)
        if obj is None:
            light = bpy.data.lights.new(name, 'AREA')
            obj = bpy.data.objects.new(name, light)
            collection.objects.link(obj)
        elif obj.type != 'LIGHT':
            raise RuntimeError(f'Expected light object for {name}')
        obj.location = location
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = Vector(aim).to_track_quat('-Z', 'Y')
        obj.data.shape = 'RECTANGLE'
        obj.data.size = size_x
        obj.data.size_y = size_y
        obj.data.spread = math.radians(spread_deg)
        obj.data.energy = energy
        obj.data.color = color
        obj.visible_camera = False
        obj.visible_glossy = False

    if bpy.data.objects.get('Light_Vestibule_2') is None:
        raise RuntimeError('Missing Light_Vestibule_2')
    configure_area('Light_Vestibule_2', (3.85, 1.435, 4.25), (0.0, 0.0, -1.0), 1.30, 2.00, 165.0, 240.0, (0.99, 0.99, 0.99))
    configure_area('Light_Vestibule_2_WallWash', (3.45, 1.435, 2.35), (1.375, 0.0, -1.0), 1.30, 2.00, 150.0, 75.0, (1.0, 0.985, 0.96))
    configure_area('Light_Vestibule_2_Bounce', (3.85, 1.435, 0.75), (0.0, 0.0, 1.0), 1.30, 2.00, 160.0, 100.0, (1.0, 0.98, 0.94))


def main():
    hashes = {p: hashlib.sha256((ROOT / p).read_bytes()).hexdigest() for p in PROTECTED}
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'blender/models/museum.blend'))
    refresh_and_upgrade_materials()
    tune_vestibule_lighting()
    for path in (BAKES, WEB / 'lightmaps'):
        path.mkdir(parents=True, exist_ok=True)
    triangles = consolidate()
    base.configure_cycles()
    scene = bpy.context.scene
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.render.bake.margin = 8
    scene.render.bake.margin_type = 'EXTEND'
    scene.render.bake.use_clear = True
    manifest = {'uvChannel': 1, 'encoding': 'sRGB', 'flipY': False, 'atlases': {}, 'excludedMeshes': EXCLUDED}
    for key, (resolution, names) in ATLAS.items():
        objects, materials = prepare_atlas(key, names)
        manifest['atlases'][key] = bake(key, resolution, objects, materials)
    (WEB / 'lightmaps/manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'blender/models/museum-baked.blend'))
    export(WEB / 'museum-high.glb', 92)
    # Keep 1024x1024 material textures in the web GLB while fitting inside the 5 MB budget.
    for image in bpy.data.images:
        if image.name == 'ao_walls_export' and image.size[0] > 1024:
            image.scale(1024, 1024)
            image.pack()
    web_glb = WEB / 'museum.glb'
    export(web_glb, 85)
    if web_glb.stat().st_size >= 4_900_000:
        export(web_glb, 78)
    if web_glb.stat().st_size >= 4_900_000:
        for image in bpy.data.images:
            norm_path = image.filepath.replace('\\', '/')
            if '/materials/extra/' in norm_path and image.size[0] > 768:
                image.scale(768, 768)
                image.pack()
        export(web_glb, 78)
    assert web_glb.stat().st_size < 5_000_000, web_glb.stat().st_size
    assert hashes == {p: hashlib.sha256((ROOT / p).read_bytes()).hexdigest() for p in PROTECTED}
    (ROOT / 'reconstruction/validation/phase5-preservation.json').write_text(json.dumps({'sha256': hashes, 'triangles': triangles}, indent=2), encoding='utf-8')
    contact_sheet()
    print('Phase 5 export complete', flush=True)


if __name__ == '__main__':
    main()
