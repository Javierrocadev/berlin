"""Read-only GLB, lightmap, preservation and Blender scene audit for Phase 5."""
from pathlib import Path
import hashlib
import io
import json
import struct
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
REQUIRED = {'DieWelle_Root', 'DieWelle_Canvas', 'DieWelle_Mitered_Acanthus_Frame',
            'DieWelle_Museum_Title_Plaque', 'Arch_Floor', 'Arch_Walls', 'Arch_Ceiling',
            'Arch_Window_Structure', 'Arch_Window_Blinds', 'Arch_Ornament_Trim', 'Furniture_Bench'}


def blend_check(output):
    import bpy
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / 'blender/models/museum-baked.blend'))
    root = bpy.data.objects['DieWelle_Root']
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    checks = {
        'anchor': all(abs(a-b) < 1e-5 for a,b in zip(root.location, (-2.405,2.195,1.84))),
        'children': all(bpy.data.objects[n].parent == root for n in ('DieWelle_Canvas','DieWelle_Mitered_Acanthus_Frame')),
        'semantic_nodes': REQUIRED <= {o.name for o in bpy.data.objects},
        'no_navigation': not any(o.name.startswith(('Nav_','cam_')) for o in bpy.data.objects),
        'uv_order': all([u.name for u in o.data.uv_layers] == ['UVMap','UVMap_Bake'] and o.data.uv_layers[0].active_render for o in meshes if o.name not in ('DieWelle_Canvas','DieWelle_Museum_Title_Plaque','Arch_Window_Blinds','Arch_Ornament_Trim')),
        'packed_images': all(im.packed_file for im in bpy.data.images if im.source == 'FILE'),
    }
    triangles = sum(len(p.vertices)-2 for o in meshes for p in o.data.polygons)
    checks['triangle_budget'] = triangles <= 60000
    Path(output).write_text(json.dumps({'checks':checks,'triangles':triangles}),encoding='utf-8')


def read_glb(path, manifest):
    raw = path.read_bytes()
    magic, version, length = struct.unpack_from('<4sII',raw)
    assert magic == b'glTF' and version == 2 and length == len(raw)
    size, kind = struct.unpack_from('<II',raw,12)
    assert kind == 0x4e4f534a
    doc = json.loads(raw[20:20+size])
    assert doc['asset']['version'] == '2.0'
    names = {n.get('name','') for n in doc.get('nodes',[])}
    primitives = [p for m in doc.get('meshes',[]) for p in m['primitives']]
    extensions = doc.get('extensionsUsed',[])
    checks = {
        'valid_glb': True,
        'extensions': {'KHR_draco_mesh_compression','EXT_texture_webp'} <= set(extensions),
        'semantic_nodes': REQUIRED <= names,
        'node_budget': len(doc['nodes']) <= 12,
        'primitive_budget': len(primitives) <= 35,
        'no_navigation': not any(n.startswith('Nav_') for n in names),
        'no_cameras': not doc.get('cameras') and not any(n.startswith('cam_') for n in names),
        'compressed_primitives': all('KHR_draco_mesh_compression' in p.get('extensions',{}) for p in primitives),
    }
    baked_names = {name for atlas in manifest['atlases'].values() for name in atlas['meshes']}
    baked_primitives = [p for n in doc['nodes'] if n.get('name') in baked_names for p in doc['meshes'][n['mesh']]['primitives']]
    checks['dual_uv'] = all({'TEXCOORD_0','TEXCOORD_1'} <= set(p['attributes']) for p in baked_primitives)
    checks['ao_uv1'] = all(doc['materials'][p['material']].get('occlusionTexture',{}).get('texCoord') == 1 for p in baked_primitives)
    # Decode the actual embedded WebP bytes, not just source image filenames.
    from PIL import Image
    binary_start = 20 + size + 8
    image_sizes = {}
    for node in doc['nodes']:
        if node.get('name') not in ('DieWelle_Canvas', 'DieWelle_Museum_Title_Plaque'):
            continue
        primitive = doc['meshes'][node['mesh']]['primitives'][0]
        mat = doc['materials'][primitive['material']]
        texture = doc['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
        source = texture['extensions']['EXT_texture_webp']['source']
        view = doc['bufferViews'][doc['images'][source]['bufferView']]
        offset = binary_start + view.get('byteOffset', 0)
        with Image.open(io.BytesIO(raw[offset:offset+view['byteLength']])) as image:
            image_sizes[node['name']] = list(image.size)
    checks['artwork_resolution'] = image_sizes.get('DieWelle_Canvas') == [1654,1284]
    checks['plaque_resolution'] = image_sizes.get('DieWelle_Museum_Title_Plaque') == [1024,680]
    checks['manifest_materials'] = {m for a in manifest['atlases'].values() for m in a['materials']} <= {m['name'] for m in doc['materials']}
    triangles = sum(doc['accessors'][p['indices']]['count']//3 for p in primitives)
    checks['triangle_budget'] = triangles <= 60000
    if path.name == 'museum.glb':
        checks['byte_budget'] = len(raw) < 5_000_000
    return {'checks': checks, 'bytes':len(raw), 'nodes':len(doc['nodes']), 'primitives':len(primitives),
            'triangles':triangles,'navigation_nodes':sum(n.startswith('Nav_') for n in names),
            'camera_nodes':sum(n.startswith('cam_') for n in names),'extensions':extensions}


def audit():
    import numpy as np
    from PIL import Image
    folder = ROOT / 'public/models/lightmaps'
    manifest = json.loads((folder/'manifest.json').read_text())
    checks = {'manifest_header': manifest['uvChannel'] == 1 and manifest['encoding'] == 'sRGB' and manifest['flipY'] is False,
              'four_atlases':set(manifest['atlases']) == {'floor','walls','ceiling','furniture'}}
    lightmaps = {}
    ao_maps = {}
    for key, atlas in manifest['atlases'].items():
        with Image.open(folder/atlas['file']) as image:
            array = np.asarray(image.convert('RGB'),dtype=float)/255
            lightmaps[key] = {'mean':float(array.mean()),'std':float(array.std()),'intensity':atlas['lightMapIntensity'],'resolution':list(image.size)}
            checks[f'{key}_lightmap'] = bool(image.format == 'WEBP' and list(image.size) == atlas['resolution']
                and .08 <= array.mean() <= .92 and array.std() > .001 and atlas['lightMapIntensity'] >= 1)
        with Image.open(ROOT/'blender/bakes'/f'ao_{key}.png') as ao_img:
            ao_arr = np.asarray(ao_img.convert('RGB'),dtype=float)/255
            ao_maps[key] = {'mean':float(ao_arr.mean()),'std':float(ao_arr.std()),'max':float(ao_arr.max()),'resolution':list(ao_img.size)}
            checks[f'{key}_ao'] = bool(list(ao_img.size) == atlas['resolution']
                and .25 <= ao_arr.mean() <= .99 and ao_arr.std() > .01 and ao_arr.max() >= .85)
    preservation = json.loads((ROOT/'reconstruction/validation/phase5-preservation.json').read_text())
    checks['protected_files'] = all(hashlib.sha256((ROOT/p).read_bytes()).hexdigest() == value for p,value in preservation['sha256'].items())
    with tempfile.TemporaryDirectory(prefix='museum-audit-') as tmp:
        output = Path(tmp)/'blend.json'
        result = subprocess.run([r'C:\Program Files\Blender Foundation\Blender 4.5\blender.exe','--background','--python-exit-code','1','--python',str(Path(__file__).resolve()),'--','--blend-check',str(output)],capture_output=True,text=True)
        if result.returncode or not output.exists():
            raise RuntimeError(result.stdout[-2000:] + result.stderr[-2000:])
        blend = json.loads(output.read_text())
    glbs = {name:read_glb(ROOT/'public/models'/name,manifest) for name in ('museum.glb','museum-high.glb')}
    report = {'checks':checks,'glbs':glbs,'lightmaps':lightmaps,'ao_maps':ao_maps,'blend':blend}
    report['all_passed'] = all(checks.values()) and all(blend['checks'].values()) and all(all(g['checks'].values()) for g in glbs.values())
    (ROOT/'reconstruction/validation/phase5-export-check.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report,indent=2))
    return report


if __name__ == '__main__':
    if '--blend-check' in sys.argv:
        blend_check(sys.argv[sys.argv.index('--blend-check')+1])
    else:
        assert audit()['all_passed'], 'Phase 5 export audit failed'
