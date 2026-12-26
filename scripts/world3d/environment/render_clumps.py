"""Знімає пучки трави й квітів із моделей Poly Haven (CC0) у прозорі картки.
blender -b --disable-autoexec -P render_clumps.py -- <тека моделей> <куди>"""
import math
import random
import sys

import bpy

SOURCE, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
SIDE = 1536
# назва: (моделі, частини назв, кількість кущиків, розкид по ширині, ширина кадру, розтяг угору)
CLUMPS = {
    "lush": (["grass_medium_01"], ("large", "mid"), 9, 0.2, 0.62, 2.1),
    "dry": (["grass_medium_02"], ("_c", "_d", "_e"), 7, 0.2, 0.72, 1.35),
    "clover": (["celandine_01"], ("_a_", "_b_", "_d_", "_e_"), 7, 0.2, 0.62, 1.0),
    "nettle": (["nettle_plant"], ("tall", "medium"), 6, 0.1, 0.36, 1.0),
    "dandelion": (["dandelion_01"], ("_a_", "_b_", "_c_"), 3, 0.09, 0.42, 1.25),
    "daisies": (["flower_heliophila"], ("small", "medium"), 2, 0.08, 0.6, 1.1),
    "violets": (["periwinkle_plant"], ("LOD0",), 5, 0.16, 0.5, 1.0),
    "marigold": (["flower_ursinia"], ("LOD0",), 5, 0.14, 0.56, 1.35),
}


def load_parts(models, marks):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for model in models:
        bpy.ops.import_scene.gltf(filepath=f"{SOURCE}/{model}/{model}.gltf")
    parts = [item for item in bpy.data.objects if item.type == "MESH" and "LOD1" not in item.name and "LOD2" not in item.name]
    chosen = [item for item in parts if any(mark in item.name for mark in marks)]
    for item in parts:
        item.hide_render = True
    return chosen


def plant(parts, count, spread, stretch, dice):
    for index in range(count):
        copy = dice.choice(parts).copy()
        copy.parent = None
        copy.rotation_mode = "XYZ"
        copy.location = ((index / max(1, count - 1) - 0.5) * 2 * spread, dice.uniform(-0.12, 0.12), 0)
        copy.rotation_euler = (0, 0, dice.uniform(0, math.tau))
        size = dice.uniform(0.8, 1.15)
        copy.scale = (size, size, size * stretch)
        copy.hide_render = False
        bpy.context.scene.collection.objects.link(copy)


def shoot(name, width):
    scene = bpy.context.scene
    camera = bpy.data.objects.new("eye", bpy.data.cameras.new("eye"))
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = width
    tilt = math.radians(14)
    camera.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    camera.location = (0, -4 * math.cos(tilt), width / 2 * 0.94 + 4 * math.sin(tilt))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "FLAT"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.render_aa = "16"
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = scene.render.resolution_y = SIDE
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)


for name, (models, marks, count, spread, width, stretch) in CLUMPS.items():
    plant(load_parts(models, marks), count, spread, stretch, random.Random(name))
    shoot(name, width)
