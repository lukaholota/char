"""Осідання тканини у Blender: вхід і вихід — npz із точками."""
import bpy, sys, json, numpy as np
src,dst=sys.argv[sys.argv.index("--")+1:]; d=np.load(src); q=json.loads(str(d["facts"])); bpy.ops.wm.read_factory_settings(use_empty=True); scene=bpy.context.scene; scene.gravity=(0,-9.8*q.get("gravity",1),0)
def add(name,v,f):
    m=bpy.data.meshes.new(name); m.from_pydata(v.tolist(),[],f.tolist()); o=bpy.data.objects.new(name,m); scene.collection.objects.link(o); return o
for wall in q.get("walls",["wall"]):
    w=np.load(src.rsplit("/",1)[0]+f"/{wall}.npz"); o=add(wall,w["v"],w["f"]); o.modifiers.new("hit","COLLISION"); o.collision.thickness_outer=q.get("gap",.003); o.collision.thickness_inner=.02; o.collision.cloth_friction=q.get("friction",8); o.collision.damping=.4
c=add("cloth",d["v"],d["f"]); c.shape_key_add(name="start"); k=c.shape_key_add(name="rest"); k.value=0; k.data.foreach_set("co",d["rest"].reshape(-1)); m=c.modifiers.new("cloth","CLOTH"); s,h=m.settings,m.collision_settings
s.quality=q.get("quality",8); s.mass=q.get("mass",.25); s.air_damping=q.get("air",2); s.tension_stiffness=q.get("stiff",20); s.compression_stiffness=q.get("press",q.get("stiff",20)); s.shear_stiffness=q.get("shear",8); s.bending_stiffness=q.get("bend",.4); s.tension_damping=s.compression_damping=10; s.shear_damping=8; s.bending_damping=.8; s.rest_shape_key=k
if "pressure" in q: s.use_pressure=True; s.uniform_pressure_force=q["pressure"]
pin=d["pin"]
if pin.max()>0:
    g=c.vertex_groups.new(name="pin")
    for i in np.flatnonzero(pin>.001): g.add([int(i)],float(pin[i]),"REPLACE")
    s.vertex_group_mass="pin"; s.pin_stiffness=q.get("pinning",1)
h.distance_min=q.get("gap",.003); h.collision_quality=q.get("hits",3); h.use_self_collision=q.get("own",True); h.self_distance_min=q.get("own_gap",.0025); h.self_friction=3
n=q.get("frames",60); m.point_cache.frame_end=n
for t in range(1,n+1):
    scene.frame_set(t)
    if t%10==0: print("кадр",t,flush=True)
e=c.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=e.to_mesh(); v=np.empty(len(me.vertices)*3); me.vertices.foreach_get("co",v); np.savez(dst,v=v.reshape(-1,3))
