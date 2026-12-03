"""Render the editorial package illustration using Blender 4.2 LTS (bpy).
The geometry is an authored conceptual package. No GDS or manufactured part is implied.
Usage: python render-package.py OUTPUT.png
"""
import bpy
import math
import random
import sys
from mathutils import Vector

rng = random.Random(711)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, color, metal, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    node = m.node_tree.nodes.get("Principled BSDF")
    for name, value in (("Base Color", (*color, 1)), ("Metallic", metal), ("Roughness", rough)):
        node.inputs[name].default_value = value
    return m

ceramic = material("Lapped graphite", (.029,.031,.037), .68,.28)
edge = material("Nickel ceramic edge", (.105,.111,.115), .89,.22)
gold = material("Gold bond metal", (.73,.43,.14), .84,.28)
bright = material("Fine gold", (.94,.71,.37), .86,.21)
tarnish = material("Dark interconnect", (.18,.112,.056), .8,.31)
silicon = material("Silicon face", (.043,.043,.049), .79,.3)
alloys = [tarnish, edge, bright, gold, silicon]
group = {}
def box(name, dims, loc, mat, bevel=0):
    if not bevel:
        vs, fs = group.setdefault(mat, ([], []))
        n = len(vs)
        w,h,d = (v/2 for v in dims)
        x,y,z = loc
        vs.extend((x+dx*w,y+dy*h,z+dz*d) for dz in (-1,1) for dy in (-1,1) for dx in (-1,1))
        fs.extend(tuple(n+i for i in f) for f in ((0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(3,2,6,7),(2,0,4,6)))
        return
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.data.materials.append(mat)
    mod=obj.modifiers.new("Polished edge","BEVEL"); mod.width=bevel;mod.segments=4
    obj.modifiers.new("Normals","WEIGHTED_NORMAL")

def rail(name,side,z,width,thick,mat):
    for s in (-1,1):
        box(name,(side,width,thick),(0,s*(side-width)/2,z),mat)
        box(name,(width,side-2*width,thick),(s*(side-width)/2,0,z),mat)

def trace(points, mat, radius):
    curve = bpy.data.curves.new("Conductor", "CURVE")
    curve.dimensions = "3D";curve.resolution_u=1;curve.bevel_depth=radius;curve.bevel_resolution=2
    poly = curve.splines.new("POLY"); poly.points.add(len(points)-1)
    for p, v in zip(poly.points,points):p.co = (*v, 1)
    obj=bpy.data.objects.new("Conductor",curve);scene.collection.objects.link(obj);curve.materials.append(mat)

box("Graphite carrier",(5.25,5.25,.22),(0,0,.05),ceramic,.075)
box("Nickel seam",(5.18,5.18,.075),(0,0,.18),edge,.042)
box("Bond carrier",(5.10,5.10,.13),(0,0,.27),ceramic,.046)
box("Gold seal ring",(4.66,4.66,.085),(0,0,.36),gold,.04)
box("Stepped cavity",(4.56,4.56,.065),(0,0,.408),ceramic,.03)
box("Inner seat",(4.23,4.23,.073),(0,0,.449),edge,.023)
box("Exposed circuit",(4.12,4.12,.055),(0,0,.499),silicon,.016)
rail("Scribe ring",4.06,.534,.023,.014,bright)
rail("Inner ring",3.96,.534,.011,.011,tarnish)
def rotated(x,y,side):
    return ((x,y),(-y,x),(-x,-y),(y,-x))[side]
for side in range(4):
    for i in range(40):
        a=(i-19.5)*.122
        dims=(.063,.40,.044) if side%2==0 else (.40,.063,.044)
        def pin(rad,z,d,m):
            x,y=rotated(a,rad,side);box("Package contact",d,(x,y,z),m)
        pin(2.71,.034,dims,gold)
        pin(2.91,-.005,(.071,.129,.04) if side%2==0 else (.129,.071,.04),bright)
        if i % 2 == 0:
            p=rotated(a,2.49,side);q=rotated(a*.78,2.034,side)
            trace([(*p,.353),((p[0]+q[0])/2,(p[1]+q[1])/2,.445),(*q,.539)],bright,.009)
    for i in range(13):
        a=(i-6)*.267
        coords=[(a,2.94),(a,3.2+abs(i-6)*.08),(a*1.56,3.58+abs(i-6)*.09),(a*1.56,4.15+abs(i-6)*.06)]
        trace([(*rotated(x,y,side),-.054) for x,y in coords],tarnish,.006)
# Repeated macro textures are deliberately abstract. Their regularity gives scale.
for row in range(10):
    for col in range(11):
        x=(col-5)*.347;y=(row-4.5)*.381
        if abs(x)<1.18 and abs(y)<.78:continue
        box("Macro",(.31,.34,.012),(x,y,.535),rng.choice([tarnish,ceramic,edge]))
        for j in range(10):
            for k in range(3):
                wide=rng.uniform(.045,.095)
                mat=rng.choice(alloys)
                box("Interconnect",(wide,.012,.006),(x-.102+k*.098,y-.14+j*.03,.547),mat)
        box("Bus",(.315,.009,.009),(x,y+.169,.547),gold)
for i in range(14):
    y=(i-6.5)*.032
    for s in (-1,1):
        trace([(s*.92,y,.554),(s*1.13,y,.554),(s*1.31,y+.15,.554),(s*1.66,y+.15,.554)],gold,.005)
box("Inscribed face",(2.28,1.47,.038),(0,0,.552),ceramic,.018)
def lettering(label, y, size, mat):
    c=bpy.data.curves.new("Inscription","FONT");c.body=label;c.size=size;c.align_x="CENTER";c.align_y="CENTER";c.space_character=1.12
    o=bpy.data.objects.new(label,c);scene.collection.objects.link(o);o.location=(0,y,.575);c.materials.append(mat)
lettering("MORPH",.15,.42,bright)
lettering("TEMPORAL ENGINE",-.21,.092,edge)
lettering("M6   /   V2",-.43,.082,gold)
for mat,(vertices,faces) in group.items():
    mesh=bpy.data.meshes.new(mat.name);mesh.from_pydata(vertices,[],faces);mesh.update()
    ob=bpy.data.objects.new(mat.name,mesh);scene.collection.objects.link(ob);mesh.materials.append(mat)
def aim(obj, target=(0,0,0)):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
def light(name,loc,color,power,size):
    d=bpy.data.lights.new(name,"AREA");d.energy=power;d.shape="DISK";d.size=size;d.color=color
    ob=bpy.data.objects.new(name,d);scene.collection.objects.link(ob);ob.location=loc;aim(ob)
light("Softbox",(-4,-5,8),(1,.94,.82),1400,6.0)
light("Cool edge",(4,3,6),(.79,.83,1),1500,4.2)
light("Rim strip",(-5,3,3),(1,.76,.45),850,3.2)
light("Front fill",(3,-7,3),(.82,.87,1),650,5.5)
world=bpy.data.worlds.new("Studio");scene.world=world;world.use_nodes=True
world.node_tree.nodes["Background"].inputs["Color"].default_value=(.30,.31,.34,1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value=.6
d=bpy.data.cameras.new("Plate camera");cam=bpy.data.objects.new("Plate camera",d);scene.collection.objects.link(cam)
cam.location=(5.35,-8.7,7.7);aim(cam,(0,0,.06));d.type="ORTHO";d.ortho_scale=10.15;scene.camera=cam
scene.render.engine="CYCLES";scene.cycles.samples=22;scene.cycles.use_denoising=True
scene.render.threads_mode="FIXED";scene.render.threads=6
scene.render.resolution_x=1500;scene.render.resolution_y=1000;scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format="PNG";scene.render.image_settings.color_mode="RGBA"
scene.render.filepath=sys.argv[-1];bpy.ops.render.render(write_still=True)
