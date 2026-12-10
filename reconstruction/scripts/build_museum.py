"""Phase 4 editable reconstruction, preserving the v0.3 footprint and floor algorithm.

Run: blender --background --python reconstruction/scripts/build_museum.py
The blockout module supplies immutable construction primitives and calibrated
geometry only; its main function is never called and its outputs are untouched.
Only scene-config.json and camera-config.json supply scene measurements.
"""
from __future__ import annotations
import json
import math
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_blockout as base

ROOT = base.ROOT
MATERIALS = ROOT / "blender/materials"
BLEND_OUT = ROOT / "blender/models/museum.blend"
GLB_OUT = ROOT / "public/models/museum.glb"
RENDERS = ROOT / "blender/renders/phase4"
v = base.v


def textured(mat, name, strength=1):
    nt=mat.node_tree; bsdf=nt.nodes.get("Principled BSDF")
    for kind,socket in (("albedo","Base Color"),("roughness","Roughness"),("metallic","Metallic"),("normal","Normal")):
        path=MATERIALS/f"{name}_{kind}.png"
        if not path.exists():
            continue
        tex=nt.nodes.new("ShaderNodeTexImage")
        tex.image=bpy.data.images.load(str(path),check_existing=True)
        tex.extension="REPEAT"; tex.label=f"Original procedural {kind}"
        if kind != "albedo": tex.image.colorspace_settings.name="Non-Color"
        if kind == "normal":
            normal=nt.nodes.new("ShaderNodeNormalMap")
            normal.inputs["Strength"].default_value=strength
            nt.links.new(tex.outputs["Color"],normal.inputs["Color"])
            nt.links.new(normal.outputs["Normal"],bsdf.inputs[socket])
        else: nt.links.new(tex.outputs["Color"],bsdf.inputs[socket])
    return mat


def materials():
    # Fail before scene construction if generation was interrupted or not run.
    for stem in ('ceiling_coffer','frieze_scroll','dado_trim','frame_acanthus','terracotta_plaster','marble_red','marble_dark','marble_cream','walnut'):
        for kind in ('albedo','normal','roughness'):
            if not (MATERIALS/f'{stem}_{kind}.png').is_file():
                raise FileNotFoundError(f'Generate ornament textures first: {stem}_{kind}.png')
    plaque_path=ROOT/'blender/textures/plaque_die_welle_albedo.png'
    if not plaque_path.is_file():
        raise FileNotFoundError(f'Generate plaque texture first: {plaque_path.name}')
    specs={
        "terracotta":((.36,.062,.028,1),.82,0),
        "dado_green":((.020,.044,.023,1),.38,0),
        "frieze_green":((.055,.072,.038,1),.62,0),
        "gold":((.48,.34,.095,1),.34,.85),
        "gold_frame":((.58,.41,.11,1),.30,.88),
        "marble_red":((.24,.065,.030,1),.25,0),
        "marble_dark":((.020,.030,.020,1),.24,0),
        "marble_cream":((.44,.42,.34,1),.28,0),
        "plaster_ceiling":((.44,.42,.31,1),.85,0),
        "white_plaster":((.56,.56,.47,1),.74,0),
        "blind_backlit":((.76,.85,.88,1),.85,0),
        "dark_bronze_mullion":((.055,.045,.035,1),.42,.35),
        "radiator_dark":((.045,.036,.028,1),.55,.25),
        "bench_walnut":((.085,.045,.022,1),.32,0),
        "bench_cream":((.64,.59,.46,1),.50,0),
        "vestibule_teal":((.015,.095,.052,1),.72,0),
        "plaque_bronze":((.107,.045,.011,1),.42,.20),
    }
    mats={k:base.make_pbr_material("P3_"+k,c,r,m) for k,(c,r,m) in specs.items()}
    for key,tex in (("terracotta","terracotta_plaster"),("frieze_green","frieze_scroll"),("gold_frame","frame_acanthus"),("plaster_ceiling","ceiling_coffer"),("bench_walnut","walnut")):
        textured(mats[key],tex,strength=1.4 if key=="plaster_ceiling" else 1)
    for key in ("marble_red","marble_dark","marble_cream"): textured(mats[key],key)
    mats["trim"]=textured(base.make_pbr_material("P3_Greek_Key",(.5,.4,.15,1)),"dado_trim")
    mats["plaque_face"]=base.make_pbr_material("P3_plaque_face",(.107,.045,.011,1),.42,.20)
    plaque_nt=mats["plaque_face"].node_tree;plaque_bsdf=plaque_nt.nodes.get("Principled BSDF")
    plaque_tex=plaque_nt.nodes.new("ShaderNodeTexImage")
    plaque_tex.image=bpy.data.images.load(str(plaque_path),check_existing=True)
    plaque_tex.extension="EXTEND";plaque_tex.image.colorspace_settings.name="sRGB"
    plaque_nt.links.new(plaque_tex.outputs["Color"],plaque_bsdf.inputs["Base Color"])
    bsdf=mats["blind_backlit"].node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Emission Color"].default_value=(.75,.86,.90,1)
    bsdf.inputs["Emission Strength"].default_value=1.7
    bsdf.inputs["Transmission Weight"].default_value=.12
    return mats


def projected_uv(obj, scale=1):
    """Explicit metric UVs for solids; special frieze and tile parameterizations."""
    mesh=obj.data
    if mesh.uv_layers: return
    uv=mesh.uv_layers.new(name="UVMap")
    for face in mesh.polygons:
        n=face.normal
        tangent=Vector((-n.y,n.x,0)).normalized() if abs(n.z)<.7 else Vector((1,0,0))
        mat=mesh.materials[face.material_index] if mesh.materials else None
        frieze=mat and "frieze" in mat.name
        for li in face.loop_indices:
            co=mesh.vertices[mesh.loops[li].vertex_index].co
            if frieze: u,w=co.dot(tangent)/1.20,(co.z-3.83)/.62
            elif abs(n.z)>.7: u,w=co.x*scale,co.y*scale
            else: u,w=co.dot(tangent)*scale,co.z*scale
            if obj.name=="Floor_Checkerboard_Tiles":
                # Each connected tile gets a deterministic rigid UV transform.
                center=face.center
                row=math.floor((center.y-.60)/.43); col=math.floor((center.x+1.935)/.43)
                seed=(row*92821+col*68917)&0xffff
                angle=(seed%4)*math.pi/2
                u,w=co.x/.43,co.y/.43
                u,w=u*math.cos(angle)-w*math.sin(angle)+(seed%97)/97,w*math.cos(angle)+u*math.sin(angle)+(seed%71)/71
            uv.data[li].uv=(u,w)


def box(name,center,size,mat,col,bevel=0,angle=0):
    bm=bmesh.new();base.add_box(bm,(0,0,0),size)
    obj=base.finalize_bmesh_object(name,bm,[mat],col)
    obj.location=center;obj.rotation_euler.z=angle
    projected_uv(obj)
    if bevel:
        mod=obj.modifiers.new("Soft crafted edges","BEVEL");mod.width=bevel;mod.segments=3
        mod=obj.modifiers.new("Weighted surface normals","WEIGHTED_NORMAL")
    return obj


def wall_segments(cfg):
    hw=v(cfg["room"]["half_width_m"]); sy=v(cfg["room"]["straight_wall_end_y_m"]); ay=v(cfg["room"]["apse_center_wall_y_m"]); ahw=hw-(ay-sy)
    lw=cfg["left_wall_segments"];rw=cfg["right_wall_segments"]
    return [((hw,v(rw['panel_R1_y_start_m'])),(hw,sy)),((hw,sy),(ahw,ay)),((ahw,ay),(-ahw,ay)),((-ahw,ay),(-hw,sy)),((-hw,sy),(-hw,v(lw['panel_L2_y_start_m']))),((-hw,v(lw['panel_L1_y_end_m'])),(-hw,v(lw['panel_L1_y_start_m'])))]


def wall_details(cfg,mats,col):
    el=cfg['elevations']; dado=v(el['dado_top_z_m']); zbase=v(el['baseboard_height_m'])
    for idx,(pa,pb) in enumerate(wall_segments(cfg)):
        a=Vector((*pa,0));b=Vector((*pb,0));u=(b-a).normalized();normal=Vector((-u.y,u.x,0));length=(b-a).length
        def part(label,s0,s1,z0,z1,depth,mat):
            center=a+u*((s0+s1)/2)+normal*depth
            center.z=(z0+z1)/2
            return box(f"Wall_{idx}_{label}",center,(s1-s0,.012,z1-z0),mats[mat],col,angle=math.atan2(u.y,u.x))
        def outline(label,x0,x1,z0,z1,thickness,depth,mat):
            part(label+'_bottom',x0,x1,z0,z0+thickness,depth,mat)
            part(label+'_top',x0,x1,z1-thickness,z1,depth,mat)
            part(label+'_left',x0,x0+thickness,z0,z1,depth,mat)
            part(label+'_right',x1-thickness,x1,z0,z1,depth,mat)
        for z0,z1,d in ((.015,.045,.053),(.045,zbase-.035,.039),(zbase-.035,zbase+.008,.048)):
            part('Plinth',0,length,z0,z1,d,'dado_green')
        bounds=[(.10,.51),(.56,length-.56),(length-.51,length-.10)] if length>1.3 else [(.10,length-.10)]
        for j,(x0,x1) in enumerate(bounds):
            if x1<=x0: continue
            outline(f'Panel_{j}_raised_molding',x0,x1,zbase+.085,dado-.13,.035,.038,'dado_green')
            outline(f'Panel_{j}_gold_outer',x0+.008,x1-.008,zbase+.093,dado-.138,.004,.047,'gold')
            outline(f'Panel_{j}_gold_inner',x0+.055,x1-.055,zbase+.14,dado-.185,.003,.026,'gold')
            if x1-x0>2.6:
                count=math.ceil((x1-x0)/2.6)
                for k in range(1,count):
                    s=x0+(x1-x0)*k/count
                    part('Panel_joinery_seam',s-.001,s+.001,zbase+.145,dado-.19,.021,'marble_dark')
        for z in (zbase+.025,dado-.065):
            obj=part('Greek_key_band',.025,length-.025,z,z+.025,.031,'trim')
            uv=obj.data.uv_layers.active
            for f in obj.data.polygons:
                for li in f.loop_indices:
                    co=obj.data.vertices[obj.data.loops[li].vertex_index].co
                    uv.data[li].uv=(co.x/1.1,(co.z+.0125)/.025)
        top=v(el['terracotta_top_z_m'])
        for d,t in ((.024,.012),(.030,.004)):
            outline('Terracotta_stile',.025,length-.025,dado+.018,top-.004,t,d,'dado_green' if t>.005 else 'gold')
        for s in (.13,length-.13):
            part('Picture_rail_pin',s-.007,s+.007,top-.09,top-.065,.040,'gold')
        fb=v(el['frieze_bottom_z_m']);ft=v(el['frieze_top_z_m'])
        outline('Frieze_frame',.018,length-.018,fb+.018,ft-.018,.015,.028,'gold')


def cornice(cfg,mats,col):
    """Continuous mitered open sweep, terminating at both white window returns."""
    hw=v(cfg['room']['half_width_m']);sy=v(cfg['room']['straight_wall_end_y_m']);ay=v(cfg['room']['apse_center_wall_y_m']);ahw=hw-ay+sy
    end=v(cfg['left_wall_segments']['window_pilaster_y_end_m'])
    pts=[Vector((hw,end,0)),Vector((hw,sy,0)),Vector((ahw,ay,0)),Vector((-ahw,ay,0)),Vector((-hw,sy,0)),Vector((-hw,end,0))]
    z=v(cfg['elevations']['cornice_bottom_z_m']);h=v(cfg['elevations']['cornice_top_z_m'])-z
    profile=[(0,0),(.04,0),(.04,.10),(.06,.14),(.065,.24),(.08,.27),(.08,.40),(.105,.43),(.105,.62),(.12,.65),(.13,.74),(.135,.84),(.14,.94),(.14,1),(0,1)]
    bm=bmesh.new(); rings=[]
    for i,p in enumerate(pts):
        before=(p-pts[i-1]).normalized() if i else (pts[1]-p).normalized()
        after=(pts[i+1]-p).normalized() if i<len(pts)-1 else before
        n1=Vector((-before.y,before.x,0));n2=Vector((-after.y,after.x,0));bis=(n1+n2).normalized();mit=bis/bis.dot(n1)
        rings.append([bm.verts.new(p+mit*d+Vector((0,0,z+f*h))) for d,f in profile])
    for a,b in zip(rings,rings[1:]):
        for j in range(len(profile)): bm.faces.new([a[j],a[(j+1)%len(profile)],b[(j+1)%len(profile)],b[j]])
    bm.faces.new(list(reversed(rings[0])));bm.faces.new(rings[-1])
    obj=base.finalize_bmesh_object('Cornice_Mitered_Five_Orders',bm,[mats['gold']],col);projected_uv(obj)
    # Separate rhythmic dentils below the corona, with no coplanar overlap.
    for a,b in zip(pts,pts[1:]):
        u=(b-a).normalized();n=Vector((-u.y,u.x,0));length=(b-a).length
        for i in range(int(length/.065)):
            p=a+u*((i+.5)*.065)+n*.088;p.z=z+.105
            box('Cornice_Dentil',p,(.028,.025,.040),mats['gold'],col,angle=math.atan2(u.y,u.x))


def remove_old_cornice():
    obj=bpy.data.objects['Walls_And_Portals'];bm=bmesh.new();bm.from_mesh(obj.data)
    # Delete whole disconnected solids of the old three-step cornice, not walls.
    doomed=[];seen=set()
    for vertex in bm.verts:
        if vertex in seen:continue
        group=[];todo=[vertex];seen.add(vertex)
        while todo:
            cur=todo.pop();group.append(cur)
            for edge in cur.link_edges:
                nxt=edge.other_vert(cur)
                if nxt not in seen:seen.add(nxt);todo.append(nxt)
        if min(p.co.z for p in group)>=4.45-1e-5 and all(f.material_index==3 for p in group for f in p.link_faces):doomed.extend(group)
    bmesh.ops.delete(bm,geom=doomed,context='VERTS');bm.to_mesh(obj.data);bm.free()


def portal_details(cfg,mats,col):
    hw=v(cfg['room']['half_width_m'])
    for side,key,num in ((-1,'left_wall_segments',1),(1,'right_wall_segments',2)):
        c=cfg[key];y0=v(c[f'doorway_{num}_y_start_m']);y1=v(c[f'doorway_{num}_y_end_m']);h=v(c[f'doorway_{num}_clear_height_m']);aw=v(c[f'doorway_{num}_architrave_width_m'])
        for j in range(5):
            off=.018+j*.030;depth=.05+.008*math.sin(j*math.pi/4)
            for y in (y0-off,y1+off):box(f'Portal_{num}_Reeded_Jamb',(side*(hw-depth),y,h/2),(.018,.014,h),mats['gold'],col,.004)
            box(f'Portal_{num}_Reeded_Lintel',(side*(hw-depth),(y0+y1)/2,h+off),(.018,y1-y0+off*2,.014),mats['gold'],col,.004)
        # Egg forms and alternating darts: real relief, not photographic strips.
        bm=bmesh.new()
        for i in range(int(h/.065)):
            for y in (y0-.055,y1+.055):
                ret=bmesh.ops.create_uvsphere(bm,u_segments=8,v_segments=6,radius=1)
                for p in ret['verts']:
                    p.co=Vector((side*(hw-.07)+p.co.x*.012,y+p.co.y*.014,(i+.5)*.065+p.co.z*.025))
        obj=base.finalize_bmesh_object(f'Portal_{num}_Egg_and_Dart',bm,[mats['gold']],col);projected_uv(obj)
        wt=v(cfg['room']['wall_thickness_m'])
        for y in (y0+.005,y1-.005):
            for z in (.25,1.15,2.1,3.05):
                for x in (side*(hw+.06),side*(hw+wt-.06)):
                    box(f'Portal_{num}_Reveal_Molding',(x,y,z+.25),(.012,.012,.50),mats['gold'],col)
                box(f'Portal_{num}_Reveal_Rail',(side*(hw+wt/2),y,z),(wt-.10,.012,.012),mats['gold'],col)
        if num==2:
            depth=v(c['vestibule_2']['depth_x_m'])
            box('Vestibule_2_White_Plaque',(hw+wt+depth-.008,(y0+y1)/2,1.6),(.012,.52,.16),mats['white_plaster'],col)


def build_die_welle_plaque(cfg,mats,col):
    """Build the flat tilted dark-bronze label plaque to the right of Die Welle."""
    aw=cfg['artwork_die_welle'];p=aw['plaque']
    wall_x=v(aw['wall_x_m']);W=v(p['width_y_m']);L=v(p['slope_length_m']);T=v(p['thickness_m']);theta=math.radians(v(p['tilt_deg']))
    x_back=wall_x+v(p['back_edge_wall_offset_x_m']);z_back=v(p['back_edge_z_m'])
    x_center=x_back+.5*L*math.cos(theta);z_center=z_back-.5*L*math.sin(theta);y_center=v(p['center_y_m'])
    bm=bmesh.new();base.add_box(bm,(0.,0.,0.),(L,W,T));bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    uv_layer=bm.loops.layers.uv.new('UVMap')
    for face in bm.faces:
        if face.normal.z>.9:
            face.material_index=0
            for loop in face.loops:
                co=loop.vert.co
                loop[uv_layer].uv=((co.y+.5*W)/W,(.5*L-co.x)/L)
        else:
            face.material_index=1
            for loop in face.loops:
                loop[uv_layer].uv=(.5,.1)
    obj=base.finalize_bmesh_object('DieWelle_Museum_Title_Plaque',bm,[mats['plaque_face'],mats['plaque_bronze']],col,recalc_outward=False)
    obj.location=(x_center,y_center,z_center);obj.rotation_euler=(0.,theta,0.)
    return obj


def ceiling(cfg,mats,col):
    """Quarter ellipse, dense smooth rings, continuous arc-length UV coordinates."""
    room=cfg['room'];el=cfg['elevations'];hw=v(room['half_width_m']);sy=v(room['straight_wall_end_y_m']);ay=v(room['apse_center_wall_y_m']);ahw=hw-ay+sy
    corners=[Vector(p) for p in ((-hw,0,0),(hw,0,0),(hw,sy,0),(ahw,ay,0),(-ahw,ay,0),(-hw,sy,0))]
    miters=[]
    for i,p in enumerate(corners):
        a=(p-corners[i-1]).normalized();b=(corners[(i+1)%6]-p).normalized();n1=Vector((-a.y,a.x,0));n2=Vector((-b.y,b.x,0));bis=(n1+n2).normalized();miters.append(bis/bis.dot(n1))
    inset=v(el['cove_horizontal_inset_m']);z0=v(el['cornice_top_z_m']);rise=v(el['ceiling_flat_z_m'])-z0
    steps=64; samples=[];arc=0;last=None
    for j in range(steps+1):
        t=j/steps*math.pi/2;d=inset*(1-math.cos(t));z=rise*math.sin(t)
        if last:arc+=math.hypot(d-last[0],z-last[1])
        samples.append((d,z,arc));last=(d,z)
    verts=[];coords=[];faces=[]
    for d,z,s in samples:
        for p,m in zip(corners,miters):
            pos=p+m*d;verts.append((pos.x,pos.y,z0+z))
            # Unfold the cove distance, rather than compressing UVs at its foot.
            uvp=p+m*inset-m*(arc-s);coords.append((uvp.x/.85,uvp.y/.85))
    for j in range(steps):
        for i in range(6):
            k=(i+1)%6;faces.append((j*6+k,j*6+i,(j+1)*6+i,(j+1)*6+k))
    faces.append(tuple(reversed(range(steps*6,(steps+1)*6))))
    mesh=bpy.data.meshes.new('Cove_ArcLength_Mesh');mesh.from_pydata(verts,[],faces);mesh.update()
    obj=bpy.data.objects.new('Ceiling_Diamond_Coffered_Vault',mesh);base.link_obj(obj,col);mesh.materials.append(mats['plaster_ceiling'])
    uv=mesh.uv_layers.new(name='UVMap')
    for f in mesh.polygons:
        f.use_smooth=f.index<len(faces)-1
        for li in f.loop_indices:uv.data[li].uv=coords[mesh.loops[li].vertex_index]
    # Winding must point into the occupied room, not toward the shell exterior.
    assert all(f.normal.z<.01 for f in mesh.polygons), 'Ceiling normals must face down/inward'


def window_details(cfg,mats,col):
    wb=cfg['window_bay'];hw=v(cfg['room']['half_width_m']);pw=v(wb['pilaster_face_width_m']);width=v(wb['clear_opening_width_m']);top=v(wb['lintel_top_z_m']);rec=v(wb['recess_depth_y_m']);front=v(cfg['left_wall_segments']['window_pilaster_y_end_m'])
    for sign in (-1,1):
        x=sign*(hw-pw/2)
        for z,h,w,d in ((.10,.20,pw+.04,.07),(.23,.06,pw+.02,.045),(top-.35,.10,pw+.025,.045)):
            box('Window_Pilaster_Plaster_Base',(x,front+d/2,z),(w,d,h),mats['white_plaster'],col,.008)
        for dx in (-.20,-.13,.13,.20):
            box('Window_Pilaster_Channel',(x+dx,front+.012,2.36),(.022,.028,4.12),mats['white_plaster'],col,.004)
    for j in range(5):box('Window_Crown_Order',(0,.20+j*.018,top-.30+j*.058),(2*hw+.04+j*.012,.065,.036),mats['white_plaster'],col,.005)
    for x in (-width*.26,width*.26):box('Skylight_Longitudinal_Track',(x,-rec*.35,v(wb['opening_top_z_m'])-.009),(.022,rec+.18,.018),mats['dark_bronze_mullion'],col)
    rh=v(wb['radiator']['height_z_m']);rd=v(wb['radiator']['depth_y_m']);cursor=-width/2
    for idx,ratio in enumerate(wb['radiator']['bay_ratios']):
        bw=width*ratio
        for x in (cursor+.035,cursor+bw-.035):box(f'Radiator_{idx}_Stile',(x,-rec+rd+.028,rh/2),(.055,.055,rh-.06),mats['radiator_dark'],col,.005)
        for z in (.07,rh-.07):box(f'Radiator_{idx}_Rail',(cursor+bw/2,-rec+rd+.03,z),(bw-.06,.06,.045),mats['dark_bronze_mullion'],col,.004)
        for j in range(13):
            slat=box(f'Radiator_{idx}_Angled_Louver',(cursor+bw/2,-rec+rd+.023,.16+j*(rh-.30)/13),(bw-.13,.045,.022),mats['radiator_dark'],col,.003)
            slat.rotation_euler.x=math.radians(-28)
        cursor+=bw


def bench(cfg,mats,col,floor_col):
    bc=cfg['bench'];width=v(bc['width_x_m']);depth=v(bc['depth_y_m']);cy=v(bc['center_y_m']);top=v(bc['seat_top_z_m']);thick=v(bc['seat_thickness_m']);apron=v(bc['apron_height_m']);legtop=top-thick-apron
    box('Bench_Walnut_Seat',(0,cy,top-thick/2),(width,depth,thick),mats['bench_walnut'],col,.012)
    box('Bench_Seat_Overhang_Lip',(0,cy,top-thick+.008),(width+.018,depth+.015,.018),mats['bench_walnut'],col,.006)
    for z,h,w,d in ((top-thick-apron/2,apron,width-.08,depth-.08),(legtop+.01,.025,width-.05,depth-.055)):
        box('Bench_Cream_Apron',(0,cy,z),(w,d,h),mats['bench_cream'],col,.004)
    for frac in bc['leg_x_fractions'][1:3]:
        box('Bench_Joinery_Seam',(frac*width,cy+depth/2-.038,top-thick-apron/2),(.002,.003,apron-.008),mats['bench_walnut'],col)
    for idx,frac in enumerate(bc['leg_x_fractions']):
        lx=frac*width
        # A carved support profile with five grooves on both exposed faces.
        verts=[];faces=[];cross=20
        profile=[(.015,.074,.21),(.045,.078,.22),(.075,.067,.19),(.115,.049,.17),(legtop-.055,.050,.17),(legtop-.025,.066,.19),(legtop,.075,.20)]
        for z,w,d in profile:
            for side in (-1,1):
                for j in range(cross+1):
                    s=j/cross
                    flute=.007*(.5+.5*math.cos(10*math.pi*s)) if .075<z<legtop-.025 else 0
                    verts.append((lx+(2*s-1)*w,cy+side*(d-flute),z))
        ring=2*(cross+1)
        for k in range(len(profile)-1):
            for side in range(2):
                for j in range(cross):
                    a=k*ring+side*(cross+1)+j;faces.append((a,a+1,a+1+ring,a+ring))
            for j in (0,cross):faces.append((k*ring+j,k*ring+j+cross+1,(k+1)*ring+j+cross+1,(k+1)*ring+j))
        faces.extend([tuple(list(range(cross+1))+list(reversed(range(cross+1,ring)))),tuple((len(profile)-1)*ring+j for j in list(range(cross+1))+list(reversed(range(cross+1,ring))))])
        mesh=bpy.data.meshes.new('Fluted_Leg');mesh.from_pydata(verts,[],faces);mesh.update();bm=bmesh.new();bm.from_mesh(mesh)
        obj=base.finalize_bmesh_object(f'Bench_Sculpted_Fluted_Leg_{idx}',bm,[mats['bench_cream']],col);projected_uv(obj)
        for dy in (-.18,.18):
            box('Bench_Scroll_Claw_Foot',(lx,cy+dy,.036),(.15,.10,.060),mats['bench_cream'],col,.022)
        box('Bench_Tapered_Capital',(lx,cy,legtop-.008),(.15,.41,.032),mats['bench_cream'],col,.006)
    # Cut the supporting top surface: inlays must not overlap a coplanar slab.
    floor=bpy.data.objects['Floor_Dark_Perimeter'];bm=bmesh.new();bm.from_mesh(floor.data)
    bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.normal.z>.9],context='FACES_ONLY')
    hw=v(cfg['room']['half_width_m']);sy=v(cfg['room']['straight_wall_end_y_m']);ay=v(cfg['room']['apse_center_wall_y_m']);ahw=hw-ay+sy
    y0=cy-(depth-.08)/2;y1=cy+(depth-.08)/2
    def topface(points):bm.faces.new([bm.verts.new((x,y,0)) for x,y in points])
    topface([(-hw,y1),(hw,y1),(hw,sy),(ahw,ay),(-ahw,ay),(-hw,sy)])
    topface([(-hw,-.38),(hw,-.38),(hw,y0),(-hw,y0)])
    ends=[]
    for i in range(3):
        center=(i-1)*width/3;half=(width/3-.055)/2;ends.append((center-half,center+half))
    cursor=-hw
    for a,b in ends:
        topface([(cursor,y0),(a,y0),(a,y1),(cursor,y1)]);cursor=b
    topface([(cursor,y0),(hw,y0),(hw,y1),(cursor,y1)])
    bm.to_mesh(floor.data);bm.free()
    # Three 0.5 mm recessed red inlays occupy only the dark band under the seat.
    for i in range(3):
        box(f'Under_Bench_Red_Marble_Inlay_{i}',((i-1)*width/3,cy,-.0015),(width/3-.055,depth-.08,.002),mats['marble_red'],floor_col)


def frame(cfg,mats,col):
    base.build_die_welle(cfg,mats,col)
    bpy.data.objects.remove(bpy.data.objects['DieWelle_Frame'],do_unlink=True)
    aw=cfg['artwork_die_welle'];cw=v(aw['canvas_width_m']);ch=v(aw['canvas_height_m']);fw=v(aw['frame_outer_width_m']);fh=v(aw['frame_outer_height_m']);depth=v(aw['frame_depth_m'])
    # Equal configured molding widths give exact 45-degree corner miters.
    # Outer measured widths are approximate; the canvas and anchor stay exact.
    molding=v(aw['frame_moulding_width_m']);fw=cw+2*molding;fh=ch+2*molding
    # Closed cross section: sight lip, inner cove, high carved crest, outer rim.
    profile=[(0,.70),(.06,.77),(.12,.77),(.17,.62),(.24,.57),(.31,.60),(.38,.72),(.46,.93),(.54,1.0),(.62,.95),(.70,.80),(.78,.68),(.84,.72),(.90,.77),(1,.77),(1,.04),(0,.04)]
    bm=bmesh.new();rings=[];uv=bm.loops.layers.uv.new('UVMap')
    for t,d in profile:
        wy=(cw+(fw-cw)*t)/2;hz=(ch+(fh-ch)*t)/2
        rings.append([bm.verts.new((d*depth,y,z)) for y,z in ((-wy,-hz),(wy,-hz),(wy,hz),(-wy,hz))])
    for k in range(len(profile)):
        nextk=(k+1)%len(profile)
        for j in range(4):
            nxt=(j+1)%4;f=bm.faces.new([rings[k][j],rings[k][nxt],rings[nextk][nxt],rings[nextk][j]])
            # Four trapezoidal runs meet at genuine 45-degree miter joints.
            run=(fw if j%2==0 else fh)/.34
            for loop,co in zip(f.loops,((0,profile[k][0]),(run,profile[k][0]),(run,profile[nextk][0]),(0,profile[nextk][0]))):loop[uv].uv=co
    obj=base.finalize_bmesh_object('DieWelle_Mitered_Acanthus_Frame',bm,[mats['gold_frame']],col);obj.parent=bpy.data.objects['DieWelle_Root']


def navigation(cfg,cam_cfg,col):
    nav=cfg['navigation'];standing=nav['standing'];seated=nav['seated']
    polygon=[(*p,standing['eye_height_z_m']) for p in standing['walkable_polygon_xy']]
    mesh=bpy.data.meshes.new('Standing_Envelope');mesh.from_pydata(polygon,[],[tuple(range(len(polygon)))])
    obj=bpy.data.objects.new('Nav_Standing_Plane_155cm',mesh);base.link_obj(obj,col);obj.display_type='WIRE';obj.hide_render=True
    xmin=seated['rail_x_min_m'];xmax=seated['rail_x_max_m'];y=seated['rail_y_m'];z=seated['eye_height_z_m'];sweep=math.radians(seated['yaw_sweep_deg']);center=math.radians(seated['yaw_center_deg'])
    points=[(xmin,y,z),(xmax,y,z)]
    for i in range(65):
        theta=center-sweep/2+i/64*sweep;points.append((.7*math.sin(theta),y+.7*math.cos(theta),z))
    edges=[(0,1)]+[(i,i+1) for i in range(2,len(points)-1)]
    mesh=bpy.data.meshes.new('Seated_Rail_Forward_Sweep');mesh.from_pydata(points,edges,[])
    obj=bpy.data.objects.new('Nav_Seated_Rail_118cm',mesh);base.link_obj(obj,col);obj.display_type='WIRE';obj.hide_render=True
    cameras=[]
    for key in ('standing','seated'):
        entry=nav[key];name='cam_nav_'+key;data=bpy.data.cameras.new(name);data.lens=entry['lens_mm'];data.sensor_width=cam_cfg['sensor_width_mm'];data.clip_start=.05
        obj=bpy.data.objects.new(name,data);base.link_obj(obj,col);obj.location=entry['initial_position_m'];obj.rotation_mode='QUATERNION';obj.rotation_quaternion=(Vector(entry['initial_target_m'])-obj.location).to_track_quat('-Z','Y');obj.hide_render=True
        cameras.append((obj,1280,720,name))
    return cameras


def refine_lighting(cfg, col):
    """Keep the complete daylight emitter in front of the blind plane."""
    obj = bpy.data.objects['Light_Window_Daylight']
    obj.location = (0, -.10, 2.95)
    obj.data.size = 3.45
    obj.data.size_y = 2.85
    obj.data.energy = 540
    obj.data.color = (.95, .98, 1.0)
    obj.rotation_quaternion = Vector((0, math.cos(math.radians(6)), -math.sin(math.radians(6)))).to_track_quat('-Z', 'Y')
    obj.visible_camera = False
    assert obj.location.y - obj.data.size_y / 2 * math.sin(math.radians(6)) > -.32
    apse = bpy.data.objects['Light_Apse_Fill']
    apse.data.size = apse.data.size_y = 2.2
    apse.data.energy = 115
    # The original high tilted emitter intersects the curved apse crown.
    apse.location = (0, 9.65, 4.35)
    apse.visible_camera = False
    apse.visible_glossy = False
    ceil_fill = bpy.data.objects['Light_Ceiling_Fill']
    ceil_fill.data.energy = 175
    ceil_fill.visible_camera = False
    ceil_fill.visible_glossy = False
    # Constant translucent daylight exports faithfully without procedural nodes.
    blind = bpy.data.materials['P3_blind_backlit'].node_tree.nodes.get('Principled BSDF')
    blind.inputs['Emission Color'].default_value = (.75, .86, .90, 1)
    blind.inputs['Emission Strength'].default_value = 1.7


def ceiling_bounce(cfg, col):
    """Soft floor-height uplight avoids the former near-ceiling rectangle."""
    light = bpy.data.lights.new('Light_Ceiling_Reflected_Daylight', 'AREA')
    light.shape = 'RECTANGLE'
    light.size = 4.0
    light.size_y = 10.0
    light.spread = math.radians(150)
    light.energy = 260
    light.color = (1, .975, .93)
    obj = bpy.data.objects.new(light.name, light)
    base.link_obj(obj, col)
    obj.location = (0, v(cfg['room']['straight_wall_end_y_m']) / 2, .70)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector((0, 0, 1)).to_track_quat('-Z', 'Y')
    obj.visible_camera = False
    obj.visible_glossy = False


def main():
    cfg=json.loads(base.SCENE_CFG_PATH.read_text(encoding='utf-8'));cam_cfg=json.loads(base.CAM_CFG_PATH.read_text(encoding='utf-8'))
    base.clear_scene();mats=materials()
    names=['Architecture_Floor','Architecture_Walls','Architecture_Ceiling','Architecture_WindowBay','Furniture_Bench','Artwork_DieWelle','Lighting','Validation_Cameras','Navigation_Guides']
    cols={name:base.get_or_create_collection(name) for name in names}
    base.build_floor(cfg,mats,cols['Architecture_Floor'])
    base.build_walls_and_portals(cfg,mats,cols['Architecture_Walls']);remove_old_cornice()
    wall_details(cfg,mats,cols['Architecture_Walls']);cornice(cfg,mats,cols['Architecture_Walls']);portal_details(cfg,mats,cols['Architecture_Walls']);build_die_welle_plaque(cfg,mats,cols['Architecture_Walls'])
    base.build_window_bay(cfg,mats,cols['Architecture_WindowBay']);window_details(cfg,mats,cols['Architecture_WindowBay'])
    bench(cfg,mats,cols['Furniture_Bench'],cols['Architecture_Floor'])
    ceiling(cfg,mats,cols['Architecture_Ceiling']);frame(cfg,mats,cols['Artwork_DieWelle'])
    for obj in bpy.data.objects:
        if obj.type=='MESH':projected_uv(obj)
    base.build_lighting(cfg,cols['Lighting']);refine_lighting(cfg,cols['Lighting']);ceiling_bounce(cfg,cols['Lighting']);cams=base.setup_cameras(cam_cfg,cols['Validation_Cameras']);navcams=navigation(cfg,cam_cfg,cols['Navigation_Guides'])
    base.configure_cycles();scene=bpy.context.scene;scene.cycles.samples=64;scene.view_settings.exposure=-.35
    scene.camera=navcams[0][0];scene.render.resolution_x=1280;scene.render.resolution_y=720;scene.render.resolution_percentage=100
    for path in (BLEND_OUT.parent,GLB_OUT.parent,RENDERS,ROOT/'reconstruction/validation'):path.mkdir(parents=True,exist_ok=True)
    bpy.ops.file.pack_all();bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_OUT))
    # Final web GLBs are exclusively produced by bake_and_export_web.py.
    scene.render.image_settings.file_format='PNG'
    for cam,w,h,name in cams+navcams:
        scene.camera=cam;scene.render.resolution_x=w;scene.render.resolution_y=h;scene.render.filepath=str(RENDERS/f'{name}.png')
        print(f'Rendering {name} ({w}x{h})',flush=True);bpy.ops.render.render(write_still=True)
    print('Phase 4 complete; blockout outputs preserved.',flush=True)


if __name__=='__main__':main()
