import bpy, math
from mathutils import Vector
from pathlib import Path
work=Path(__file__).resolve().parents[1]/'outputs'
bpy.ops.wm.open_mainfile(filepath=str(work/'ZORVYX.blend'))
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=4;scene.cycles.max_bounces=2
scene.cycles.use_denoising=True
scene.render.resolution_x=1640;scene.render.resolution_y=650
scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new('Twilight');scene.world.color=(.044,.052,.071)
for ma in bpy.data.materials:
 if ma.name.startswith('ember'):
  ma.use_nodes=True
  bs=ma.node_tree.nodes.get('Principled BSDF')
  bs.inputs['Emission Color'].default_value=(1,.147,.01,1);bs.inputs['Emission Strength'].default_value=3
for x,y,z,power,col in [(0,-5,7,1000,(1,.83,.69)),(8,-3,4,600,(.75,.84,1)),(5,3,5,1600,(.46,.66,1))]:
 bpy.ops.object.light_add(type='AREA',location=(x,y,z))
 ob=bpy.context.object;ob.data.energy=power;ob.data.size=6;ob.data.color=col
 ob.rotation_euler=(Vector((5,0,1))-ob.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(5,-16,3.5))
cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=12.1
cam.rotation_euler=(Vector((4.45,0,1.8))-cam.location).to_track_quat('-Z','Y').to_euler()
scene.camera=cam
import sys
if '--detail' in sys.argv:
 scene.frame_set(16)
 cam.data.ortho_scale=2.75
 cam.location=(4.3,-5,1.46)
 cam.rotation_euler=(Vector((3.42,0,1.25))-cam.location).to_track_quat('-Z','Y').to_euler()
 scene.render.resolution_x=1220
 scene.render.resolution_y=840
filename='Detail.png' if '--detail' in sys.argv else 'Run.png'
if '--side' in sys.argv:
 filename='Side.png'
 for col in bpy.data.collections:
  if col.name not in ['Reid','Krothar']:col.hide_render=True
 bpy.data.objects['Reid root'].location=(1,-2.4,0)
 cam.location=(14,-6,3.3)
 cam.rotation_euler=(Vector((0,-.1,1.8))-cam.location).to_track_quat('-Z','Y').to_euler()
 cam.data.ortho_scale=7.8
 scene.render.resolution_x=1200;scene.render.resolution_y=680
bpy.ops.mesh.primitive_plane_add(size=80,location=(0,0,-.013))
floor=bpy.data.materials.new('Slate')
floor.diffuse_color=(.033,.039,.053,1)
bpy.context.object.data.materials.append(floor)
scene.render.filepath=str(work/filename)
bpy.ops.render.render(write_still=True)

