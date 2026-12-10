"""Read-only Blender audit of Phase 3 and the preserved v0.3 scene.

Run with Blender --background --python reconstruction/scripts/audit_phase3.py.
Writes only reconstruction/validation/phase3-geometry-check.json.
"""
import json
from pathlib import Path
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[2]


def signature(obj):
    return {
        'vertices':[tuple(round(c,7) for c in vertex.co) for vertex in obj.data.vertices],
        'polygons':[(tuple(p.vertices),p.material_index) for p in obj.data.polygons],
    }


def main():
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'blender/models/museum-blockout.blend'))
    baseline={name:signature(bpy.data.objects[name]) for name in ('Floor_Checkerboard_Tiles','Floor_Cream_Border','DieWelle_Canvas')}
    bpy.ops.wm.open_mainfile(filepath=str(ROOT/'blender/models/museum.blend'))
    checks={name+'_unchanged':signature(bpy.data.objects[name])==sig for name,sig in baseline.items()}
    root=bpy.data.objects['DieWelle_Root']
    checks['artwork_anchor']=all(abs(a-b)<1e-5 for a,b in zip(root.location,(-2.405,2.195,1.84)))
    for name,height in (('cam_nav_standing',1.55),('cam_nav_seated',1.18)):
        cam=bpy.data.objects[name]
        checks[name+'_height']=abs(cam.location.z-height)<1e-5
        checks[name+'_lens']=abs(cam.data.lens-28)<1e-5
        checks[name+'_collection']=cam.name in bpy.data.collections['Navigation_Guides'].objects
    checks['guides_hidden']=all(o.hide_render for o in bpy.data.collections['Navigation_Guides'].objects)
    architecture=[o for c in bpy.data.collections if c.name.startswith(('Architecture_','Furniture_','Artwork_')) for o in c.objects if o.type=='MESH']
    checks['all_architecture_has_uv']=all(o.data.uv_layers for o in architecture)
    checks['all_images_packed']=all(im.packed_file for im in bpy.data.images if im.source=='FILE')
    checks['no_reference_image_materials']=all('/references/' not in im.filepath.replace('\\','/').lower() for im in bpy.data.images)
    expected=('walnut_albedo.png','walnut_normal.png','walnut_roughness.png','marble_cream_roughness.png')
    checks['late_generated_maps_present']=all(any(Path(im.filepath).name==name for im in bpy.data.images) for name in expected)
    checks['ceiling_inward']=all(p.normal.z<.01 for p in bpy.data.objects['Ceiling_Diamond_Coffered_Vault'].data.polygons)
    plaque=bpy.data.objects.get('DieWelle_Museum_Title_Plaque')
    checks['plaque_no_3d_text']=('DieWelle_Title_Inscription' not in bpy.data.objects) and (plaque is not None)
    if plaque is not None:
        bpy.context.view_layer.update()
        corners=[plaque.matrix_world@Vector(c) for c in plaque.bound_box]
        checks['plaque_right_of_artwork']=min(c.y for c in corners)>3.10 and abs(plaque.location.y-3.27)<.02 and plaque.rotation_euler.y>.4
        checks['plaque_thin_flat_plate']=plaque.dimensions.z<=.005
    else:
        checks['plaque_right_of_artwork']=False
        checks['plaque_thin_flat_plate']=False
    checks['plaque_texture_packed']=any(Path(im.filepath).name=='plaque_die_welle_albedo.png' and im.packed_file for im in bpy.data.images)
    checks['samples_64']=bpy.context.scene.cycles.samples==64
    checks['agx']=bpy.context.scene.view_settings.view_transform=='AgX'
    checks['denoising']=bpy.context.scene.cycles.use_denoising
    checks['navigation_default_camera']=bpy.context.scene.camera.name=='cam_nav_standing'
    report={'checks':checks,'all_passed':all(checks.values()),'meshes':len(architecture),'packed_images':sum(bool(im.packed_file) for im in bpy.data.images)}
    (ROOT/'reconstruction/validation/phase3-geometry-check.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report,indent=2))
    assert report['all_passed'], 'Phase 3 geometry audit failed'


if __name__=='__main__':main()
