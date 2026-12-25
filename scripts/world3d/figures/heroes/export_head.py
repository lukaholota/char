import bpy,sys,numpy as np
out=sys.argv[-1]; dg=bpy.context.evaluated_depsgraph_get
name="GEO-head_animation_realistic"
parts=[o for o in bpy.data.objects if o.name.startswith(name+".") and o.type=="MESH"]
src=bpy.data.objects[name]
print("LICENSE",[ (o.name,o.asset_data.license if o.asset_data else None,o.asset_data.author if o.asset_data else None) for o in bpy.data.objects if o.asset_data][:12], [(c.name,c.asset_data.license,c.asset_data.author) for c in bpy.data.collections if c.asset_data][:20])
print("MODS",[(m.name,m.type,getattr(m,'total_levels',None)) for m in src.modifiers],"KEYS",src.data.shape_keys and [k.name for k in src.data.shape_keys.key_blocks],"UV",[u.name for u in src.data.uv_layers],"VG",[g.name for g in src.vertex_groups], "ATTR",[(a.name,a.domain) for a in src.data.attributes])
def grab(o,tag,extra=0):
    c=o.copy(); c.data=o.data.copy(); bpy.context.scene.collection.objects.link(c); c.hide_viewport=False; c.hide_set(False)
    for m in c.modifiers:
        if m.type=="MULTIRES": m.levels=m.render_levels=m.sculpt_levels=m.total_levels
        m.show_viewport=True
    if extra:
        s=c.modifiers.new("s","SUBSURF"); s.levels=extra; s.render_levels=extra
    bpy.context.view_layer.update()
    e=c.evaluated_get(dg()); me=e.to_mesh()
    M=np.array(c.matrix_world)
    v=np.empty(len(me.vertices)*3); me.vertices.foreach_get("co",v); v=v.reshape(-1,3)@M[:3,:3].T+M[:3,3]
    n=[p.loop_total for p in me.polygons]; f=np.empty(len(me.loops),int); me.loops.foreach_get("vertex_index",f)
    r=dict(v=v,f=f,n=np.array(n))
    if me.uv_layers: u=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get("uv",u); r["uv"]=u.reshape(-1,2)
    np.savez(f"{out}/{tag}.npz",**r); print(tag,len(v),len(n),set(n),v.min(0).round(4),v.max(0).round(4))
grab(src,"head1"); grab(src,"head2",1)
for o in parts: grab(o,o.name.split(name+".")[1].replace(".","_"))
for n in ("Hand  - Realistic","GEO-body_male_realistic"):
    grab(bpy.data.objects[n],n.split()[0].split("_")[0].lower().replace("geo-","")+"_x")
