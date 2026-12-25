"""Зразок для майстра імпорту: власна фігура на нашому скелеті з рухами → `public/world3d/samples/*.blend` і `*.fbx`.

Запуск: HOME=/private/tmp Blender -b --factory-startup -P scripts/world3d/samples/build.py -- /private/tmp/samples
Blender записує домашню теку й шлях у .blend, а файл публічний, тож збираємо поза робочою текою й копіюємо.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector

NAME = "holota-figure"
SIDES = 16
UP = Vector((0, 0, 1))
# Фігура дивиться на −Y, тож ліва рука — на +X. Кістка: (початок, кінець, батько).
MIDDLE = {
    "pelvis": ((0, 0, 0.94), (0, 0, 1.04), None),
    "spine_01": ((0, 0, 1.04), (0, 0, 1.16), "pelvis"),
    "spine_02": ((0, 0, 1.16), (0, 0, 1.3), "spine_01"),
    "spine_03": ((0, 0, 1.3), (0, 0, 1.47), "spine_02"),
    "neck_01": ((0, 0, 1.47), (0, -0.01, 1.57), "spine_03"),
    "head": ((0, -0.01, 1.57), (0, -0.01, 1.8), "neck_01"),
}
SIDE = {
    "clavicle": ((0.03, 0, 1.44), (0.17, 0, 1.44), "spine_03"),
    "upperarm": ((0.17, 0, 1.44), (0.36, 0.01, 1.25), "clavicle"),
    "lowerarm": ((0.36, 0.01, 1.25), (0.54, -0.01, 1.07), "upperarm"),
    "hand": ((0.54, -0.01, 1.07), (0.61, -0.015, 1.0), "lowerarm"),
    "thigh": ((0.095, 0, 0.93), (0.1, -0.01, 0.5), "pelvis"),
    "calf": ((0.1, -0.01, 0.5), (0.1, 0.02, 0.09), "thigh"),
    "foot": ((0.1, 0.02, 0.09), (0.1, -0.1, 0.03), "calf"),
    "ball": ((0.1, -0.1, 0.03), (0.1, -0.17, 0.03), "foot"),
}
COLORS = {"skin": (0.52, 0.31, 0.2), "tunic": (0.07, 0.17, 0.16), "trousers": (0.12, 0.09, 0.07), "leather": (0.1, 0.045, 0.02), "hair": (0.03, 0.02, 0.015), "brass": (0.6, 0.38, 0.12)}


def mirror(point, side):
    return (point[0] * side, point[1], point[2])


def list_bones():
    sided = {f"{name}_{mark}": (mirror(head, side), mirror(tail, side), f"{parent}_{mark}" if parent in SIDE else parent) for mark, side in (("l", 1), ("r", -1)) for name, (head, tail, parent) in SIDE.items()}
    return MIDDLE | sided


def build_skeleton():
    armature = bpy.data.objects.new("Skeleton", bpy.data.armatures.new("Skeleton"))
    bpy.context.collection.objects.link(armature)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in list_bones().items():
        bone = armature.data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        bone.parent = armature.data.edit_bones.get(parent) if parent else None
    bpy.ops.object.mode_set(mode="OBJECT")
    return armature


class Figure:
    """Збирає сітку з трубок; кожне кільце: (центр, півширини, ваги кісток)."""

    def __init__(self):
        self.points, self.weights, self.faces, self.paints = [], [], [], []

    def add_tube(self, paint, rings, along):
        first = len(self.points)
        across = Vector((1, 0, 0)) if abs(along.x) < 0.5 else Vector((0, 1, 0))
        across = (across - along * across.dot(along)).normalized()
        around = along.cross(across)
        for centre, (wide, deep), weights in rings:
            for step in range(SIDES):
                turn = step / SIDES * math.tau
                self.points.append(Vector(centre) + across * math.cos(turn) * wide + around * math.sin(turn) * deep)
                self.weights.append(weights)
        for ring in range(len(rings) - 1):
            for step in range(SIDES):
                one, two = first + ring * SIDES + step, first + ring * SIDES + (step + 1) % SIDES
                self.add_face(paint, (one, two, two + SIDES, one + SIDES))
        self.add_face(paint, tuple(reversed(range(first, first + SIDES))))
        self.add_face(paint, tuple(range(len(self.points) - SIDES, len(self.points))))

    def add_ball(self, paint, centre, size, bone, start=0.0, end=1.0, rows=9):
        def ring(at):
            turn = (start + (end - start) * at / rows) * math.pi
            width = max(0.02, math.sin(turn))
            return (Vector(centre) - UP * math.cos(turn) * size[2], (size[0] * width, size[1] * width), {bone: 1})
        self.add_tube(paint, [ring(at) for at in range(rows + 1)], UP)

    def add_face(self, paint, face):
        self.faces.append(face)
        self.paints.append(paint)

    def finish(self, armature):
        mesh = bpy.data.meshes.new("Figure")
        mesh.from_pydata(self.points, [], self.faces)
        for name, color in COLORS.items():
            mesh.materials.append(make_material(name, color))
        mesh.polygons.foreach_set("material_index", [list(COLORS).index(paint) for paint in self.paints])
        mesh.shade_smooth()
        figure = bpy.data.objects.new("Figure", mesh)
        bpy.context.collection.objects.link(figure)
        for name in armature.data.bones.keys():
            group = figure.vertex_groups.new(name=name)
            for point, weights in enumerate(self.weights):
                if weights.get(name):
                    group.add([point], weights[name], "REPLACE")
        figure.parent = armature
        figure.modifiers.new("Skeleton", "ARMATURE").object = armature
        return figure


def make_material(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value = (*color, 1)
    surface.inputs["Roughness"].default_value = 0.35 if name == "brass" else 0.8
    surface.inputs["Metallic"].default_value = 1 if name == "brass" else 0
    return material


def add_body(figure):
    half = {"pelvis": 0.5, "spine_01": 0.5}
    figure.add_tube("tunic", [
        ((0, 0, 0.98), (0.155, 0.115), {"pelvis": 1}), ((0, 0, 1.05), (0.15, 0.108), half), ((0, 0, 1.15), (0.16, 0.112), {"spine_01": 0.5, "spine_02": 0.5}),
        ((0, 0, 1.26), (0.182, 0.122), {"spine_02": 1}), ((0, 0, 1.36), (0.192, 0.122), {"spine_03": 1}), ((0, 0, 1.43), (0.172, 0.104), {"spine_03": 1}),
        ((0, 0, 1.475), (0.11, 0.08), {"spine_03": 1}), ((0, 0, 1.495), (0.066, 0.062), {"spine_03": 0.6, "neck_01": 0.4}),
    ], UP)
    figure.add_tube("leather", [((0, 0, 0.985), (0.163, 0.123), {"pelvis": 1}), ((0, 0, 1.03), (0.163, 0.121), {"pelvis": 1})], UP)
    figure.add_ball("brass", (0, -0.124, 1.008), (0.024, 0.01, 0.024), "pelvis", rows=5)
    figure.add_tube("skin", [((0, 0, 1.46), (0.054, 0.054), {"neck_01": 1}), ((0, -0.006, 1.6), (0.05, 0.052), {"head": 1})], UP)


def add_head(figure):
    figure.add_ball("skin", (0, -0.012, 1.68), (0.078, 0.096, 0.12), "head", rows=12)
    figure.add_ball("hair", (0, 0.004, 1.695), (0.086, 0.1, 0.112), "head", start=0.52, rows=7)
    figure.add_ball("hair", (0, 0.03, 1.66), (0.08, 0.075, 0.1), "head", start=0.12, rows=9)
    figure.add_ball("skin", (0, -0.108, 1.665), (0.012, 0.016, 0.024), "head", rows=5)
    for side in (1, -1):
        figure.add_ball("hair", (0.03 * side, -0.097, 1.69), (0.011, 0.007, 0.008), "head", rows=5)
        figure.add_ball("skin", (0.079 * side, -0.005, 1.675), (0.012, 0.02, 0.03), "head", rows=5)


def add_skirt(figure):
    """Пола туніки: ближче до боку тягнеться за своїм стегном, щоб нога не проходила крізь неї."""
    first = len(figure.points)
    figure.add_tube("tunic", [((0, 0, 0.99), (0.158, 0.118), {}), ((0, 0, 0.94), (0.192, 0.135), {}), ((0, 0, 0.86), (0.208, 0.15), {}), ((0, 0, 0.74), (0.225, 0.17), {})], UP)
    for at in range(first, len(figure.points)):
        point = figure.points[at]
        pull = max(0, min(1, (0.99 - point.z) / 0.2)) * 0.75
        left = max(0, min(1, 0.5 + point.x / 0.16))
        figure.weights[at] = {"pelvis": 1 - pull, "thigh_l": pull * left, "thigh_r": pull * (1 - left)}


def add_limbs(figure, side, mark):
    bones = {name: (Vector(mirror(head, side)), Vector(mirror(tail, side))) for name, (head, tail, _) in SIDE.items()}

    def add(paint, parts):
        rings = [(bones[name][0].lerp(bones[name][1], at), (size, size), {f"{bone}_{mark}": weight for bone, weight in weights.items()}) for name, at, size, weights in parts]
        figure.add_tube(paint, rings, (Vector(rings[-1][0]) - Vector(rings[0][0])).normalized())

    elbow, knee = {"upperarm": 0.5, "lowerarm": 0.5}, {"thigh": 0.5, "calf": 0.5}
    add("tunic", [("upperarm", -0.12, 0.05, {"clavicle": 0.7, "upperarm": 0.3}), ("upperarm", 0.08, 0.066, {"clavicle": 0.3, "upperarm": 0.7}), ("upperarm", 0.4, 0.055, {"upperarm": 1}), ("upperarm", 0.85, 0.046, {"upperarm": 0.8, "lowerarm": 0.2}), ("lowerarm", 0, 0.045, elbow), ("lowerarm", 0.2, 0.045, {"upperarm": 0.1, "lowerarm": 0.9}), ("lowerarm", 0.6, 0.04, {"lowerarm": 1})])
    add("leather", [("lowerarm", 0.56, 0.044, {"lowerarm": 1}), ("lowerarm", 0.94, 0.034, {"lowerarm": 1})])
    add("skin", [("lowerarm", 0.9, 0.025, {"lowerarm": 1}), ("hand", 0.1, 0.027, {"hand": 1}), ("hand", 0.5, 0.036, {"hand": 1}), ("hand", 1.05, 0.034, {"hand": 1}), ("hand", 1.5, 0.018, {"hand": 1})])
    figure.add_ball("skin", mirror((0.56, -0.05, 1.03), side), (0.014, 0.022, 0.026), f"hand_{mark}", rows=6)
    add("trousers", [("thigh", 0, 0.076, {"thigh": 1}), ("thigh", 0.3, 0.083, {"thigh": 1}), ("thigh", 0.82, 0.062, {"thigh": 0.85, "calf": 0.15}), ("calf", 0, 0.058, knee), ("calf", 0.18, 0.058, {"thigh": 0.1, "calf": 0.9}), ("calf", 0.5, 0.054, {"calf": 1})])
    add("leather", [("calf", 0.34, 0.064, {"calf": 1}), ("calf", 0.45, 0.062, {"calf": 1}), ("calf", 0.85, 0.045, {"calf": 1}), ("calf", 1.02, 0.046, {"calf": 0.4, "foot": 0.6})])
    sole = [(0.085, 0.03, 0.034, "foot"), (0.05, 0.045, 0.045, "foot"), (-0.02, 0.05, 0.05, "foot"), (-0.09, 0.053, 0.04, "foot"), (-0.15, 0.05, 0.032, "ball"), (-0.19, 0.028, 0.02, "ball")]
    figure.add_tube("leather", [((0.1 * side, y, high), (wide, high), {f"{bone}_{mark}": 1}) for y, wide, high, bone in sole], Vector((0, -1, 0)))


# Рух: кадр → кістка → оберти в градусах навколо осей світу: +X — нахил тулуба вперед, ноги й руки назад. «at» — зсув таза в метрах.
REST = {"upperarm_l": (0, 32, 0), "upperarm_r": (0, -32, 0), "lowerarm_l": (-14, 0, 0), "lowerarm_r": (-14, 0, 0)}


def make_stride(leg, knee, arm, elbow, lean, bob, frames):
    def pose(left, right, dip, bent_left=0, bent_right=0):
        return {
            "at": (0, 0, dip), "spine_01": (lean, 0, 0),
            "thigh_l": (-leg * left, 0, 0), "thigh_r": (-leg * right, 0, 0), "calf_l": (knee * bent_left, 0, 0), "calf_r": (knee * bent_right, 0, 0),
            "foot_l": (-8 * left, 0, 0), "foot_r": (-8 * right, 0, 0),
            "upperarm_l": (arm * left, 32, 0), "upperarm_r": (arm * right, -32, 0), "lowerarm_l": (-elbow, 0, 0), "lowerarm_r": (-elbow, 0, 0),
        }
    quarter = frames // 4
    start = pose(1, -1, -bob, 0.1, 0.35)
    return {1: start, 1 + quarter: pose(0.1, 0.35, 0, 0.12, 1), 1 + 2 * quarter: pose(-1, 1, -bob, 0.35, 0.1), 1 + 3 * quarter: pose(0.35, 0.1, 0, 1, 0.12), 1 + 4 * quarter: start}


ARMS_LOW = {"upperarm_l": (4, 32, 0), "upperarm_r": (4, -32, 0)}
FALLEN = {"at": (0, 0.42, -0.82), "pelvis": (-88, 0, 0), "upperarm_l": (0, -20, 0), "upperarm_r": (0, 10, 0), "calf_l": (16, 0, 0), "thigh_l": (-10, 0, 0)}
MOVES = {
    "Idle": {1: REST, 31: REST | ARMS_LOW | {"spine_02": (2, 0, 0), "spine_03": (-3, 0, 0), "head": (2, 0, 0)}, 61: REST},
    "Walk": make_stride(leg=26, knee=48, arm=22, elbow=18, lean=3, bob=0.022, frames=32),
    "Run": make_stride(leg=44, knee=92, arm=44, elbow=78, lean=12, bob=0.035, frames=20),
    "Attack": {
        1: REST,
        10: REST | {"upperarm_r": (-150, -30, 0), "lowerarm_r": (-60, 0, 0), "spine_02": (-8, 0, -18), "thigh_l": (-14, 0, 0), "calf_l": (14, 0, 0)},
        16: REST | {"at": (0, -0.06, -0.05), "upperarm_r": (-40, -20, 0), "lowerarm_r": (-10, 0, 0), "spine_02": (18, 0, 22), "thigh_l": (-32, 0, 0), "calf_l": (30, 0, 0), "thigh_r": (16, 0, 0)},
        22: REST | {"at": (0, -0.06, -0.05), "upperarm_r": (-22, -20, 0), "spine_02": (20, 0, 24), "thigh_l": (-32, 0, 0), "calf_l": (30, 0, 0), "thigh_r": (16, 0, 0)},
        34: REST,
    },
    "Cast": {
        1: REST,
        14: REST | {"upperarm_l": (-70, 25, 0), "upperarm_r": (-70, -25, 0), "lowerarm_l": (-70, 0, 0), "lowerarm_r": (-70, 0, 0), "spine_02": (-8, 0, 0)},
        22: REST | {"upperarm_l": (-88, 20, 0), "upperarm_r": (-88, -20, 0), "lowerarm_l": (-6, 0, 0), "lowerarm_r": (-6, 0, 0), "spine_02": (10, 0, 0)},
        40: REST,
    },
    "Hit": {1: REST, 6: REST | {"at": (0, 0.05, -0.03), "spine_02": (-16, 0, 10), "head": (-12, 0, 0), "thigh_r": (12, 0, 0), "calf_l": (12, 0, 0), "calf_r": (10, 0, 0)}, 20: REST},
    "Death": {1: REST, 10: REST | {"at": (0, 0.05, -0.12), "spine_01": (16, 0, 0), "thigh_l": (-30, 0, 0), "thigh_r": (-30, 0, 0), "calf_l": (60, 0, 0), "calf_r": (60, 0, 0)}, 26: FALLEN, 40: FALLEN},
}


def animate(armature, name, frames):
    armature.animation_data_create().action = bpy.data.actions.new(name)
    armature.animation_data.action.use_fake_user = True
    for frame, pose in frames.items():
        for bone in armature.pose.bones:
            rest = bone.bone.matrix_local.to_quaternion()
            turn = Quaternion()
            for axis, angle in zip("XYZ", pose.get(bone.name, (0, 0, 0))):
                turn = Matrix.Rotation(math.radians(angle), 3, axis).to_quaternion() @ turn
            bone.rotation_mode = "QUATERNION"
            bone.rotation_quaternion = rest.inverted() @ turn @ rest
            bone.keyframe_insert("rotation_quaternion", frame=frame)
            if bone.name == "pelvis":
                bone.location = rest.inverted() @ Vector(pose.get("at", (0, 0, 0)))
                bone.keyframe_insert("location", frame=frame)


def build(out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    armature = build_skeleton()
    figure = Figure()
    add_body(figure)
    add_head(figure)
    add_skirt(figure)
    for mark, side in (("l", 1), ("r", -1)):
        add_limbs(figure, side, mark)
    figure.finish(armature)
    for name, frames in MOVES.items():
        animate(armature, name, frames)
    armature.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_end = 61
    bpy.context.scene.frame_set(1)
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.fbx(filepath=str(out / f"{NAME}.fbx"), add_leaf_bones=False, bake_anim_use_all_actions=True, bake_anim_use_nla_strips=False)
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{NAME}.blend"), compress=True)


build(Path(sys.argv[sys.argv.index("--") + 1]).resolve())
