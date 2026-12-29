"""Майстерня предметів: матеріал, місце, рівні деталізації та збирання сітки.
Простір рушія: +Y угору, метри, предмет дивиться на −Z. Матеріал — назва шару з surface-layers.ts."""
import math
import random
from contextlib import contextmanager

import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

from bodies import Bodies, arc, bevel_sharp, curve, map_box, ring  # noqa: F401 — набори беруть їх звідси
from shading import find_corner_normal, find_shade, split_face, spread_rays

GRAINED = ("timber", "planks", "darkwood")
RAYS, REACH = 56, 0.45


class Kit(Bodies):
    def __init__(self, name: str, level: int, fine_grain=1.0):
        """fine_grain — у скільки разів волокна дерева дрібніші, ніж на стінах: меблі роблять із тонших дощок."""
        self.level, self.dice, self.fine_grain = level, random.Random(name), fine_grain
        self.place, self.is_kept = Matrix.Identity(4), True
        self.layers, self.dye = [], None
        self.piece, self.pieces, self.owners = "", {}, []
        self.points, self.normals, self.uvs, self.tints, self.facts = [], [], [], [], []
        self.use("timber")

    def use(self, layer, tint=(1, 1, 1), wear=0.35, glow=0.0, sway=0.0, dyed=False, moss=0.0, fine=1.0):
        """tint — барва або функція точки тіла; dyed — частина бере барву, яку будівельник вибрав для предмета, і tint тоді типова барва;
        fine — у скільки разів малюнок поверхні дрібніший за звичайний."""
        if dyed:
            self.dye = self.dye or tint
        self.look = {"layer": layer, "tint": tint, "wear": wear, "glow": glow, "sway": sway, "dyed": dyed, "moss": moss, "fine": fine}
        return self

    def wood(self, layer="timber", by=1.0, spread=0.13):
        tone = by * self.between(1 - spread, 1 + spread)
        return self.use(layer, (tone, tone * 0.98, tone * 0.95))

    def between(self, low, high):
        return self.dice.uniform(low, high)

    def pick(self, *by_level):
        """Своє значення для кожного рівня деталізації."""
        return by_level[min(self.level, len(by_level) - 1)]

    @contextmanager
    def at(self, x=0.0, y=0.0, z=0.0, yaw=0.0, pitch=0.0, roll=0.0, scale=1.0):
        before = self.place
        turn = Matrix.Rotation(yaw, 4, "Y") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Z")
        self.place = before @ Matrix.Translation((x, y, z)) @ turn @ Matrix.Scale(scale, 4)
        yield self
        self.place = before

    @contextmanager
    def moving(self, name, pivot, axis="x", limit=0.0):
        """Рухома частина (кришка, стулка): окрема сітка з початком у точці осі."""
        before, self.piece = self.piece, name
        self.pieces[name] = {"pivot": pivot, "axis": axis, "limit": limit}
        yield self
        self.piece = before

    @contextmanager
    def upto(self, level):
        """Дрібниці, яких здалеку не видно: на грубіших рівнях їх немає, а «випадок» решти не збивається."""
        before = self.is_kept
        self.is_kept = before and self.level <= level
        yield self
        self.is_kept = before

    @contextmanager
    def since(self, level):
        """Проста заміна дрібних частин для грубіших рівнів."""
        before = self.is_kept
        self.is_kept = before and self.level >= level
        yield self
        self.is_kept = before

    def emit(self, mesh, worn, map_face, place, smooth=34):
        """worn — стерті грані (сколи з різким краєм) або словник «вершина: частка», щоб стертість переходила плавно."""
        mesh.normal_update()
        turn = self.place @ place
        spin = turn.to_3x3().inverted().transposed()
        limit = math.cos(math.radians(smooth))
        layer = remember(self.layers, self.look["layer"])
        fine = self.look["fine"] * (self.fine_grain if self.look["layer"] in GRAINED else 1)
        tint = self.look["tint"]
        facts = (layer, round(self.look["sway"] * 100), round(self.look["glow"] * 100), int(self.look["dyed"]), round(self.look["moss"] * 100))
        shift = Vector((len(self.points) * 0.137 % 17, 3.1, 7.7))
        for face in mesh.faces:
            marks = map_face(face)
            normals = [find_corner_normal(corner, face, limit) for corner in face.verts]
            spots = [corner.co for corner in face.verts]
            shine = []
            for corner, spot in zip(face.verts, spots):
                share = worn.get(corner, 0) if isinstance(worn, dict) else face in worn
                worn_here = share * self.look["wear"] * (0.55 + 0.9 * noise.noise(spot * 11 + shift))
                shine.append(tuple(part * (1 + max(0, worn_here)) for part in (tint(spot) if callable(tint) else tint)))
            for a, b, c in split_face(spots, face.normal):
                for index in (a, b, c):
                    self.points.append(turn @ spots[index])
                    self.normals.append((spin @ normals[index]).normalized())
                    self.uvs.append((marks[index][0] * fine, marks[index][1] * fine))
                    self.tints.append(shine[index])
                    self.facts.append(facts)
                    self.owners.append(self.piece)
        mesh.free()

    def finish(self, piece="", floor=True, backing=None, reach=REACH, depth=0.62):
        """Затінення в стиках і під предметом: промені від кожної вершини по власній сітці, підлозі та стіні z = backing."""
        mine = [index for index, owner in enumerate(self.owners) if owner == piece]
        points, normals = [self.points[i] for i in mine], [self.normals[i] for i in mine]
        tree = BVHTree.FromPolygons(points, [(i, i + 1, i + 2) for i in range(0, len(points), 3)])
        fan, known, tints, facts = spread_rays(self.pick(RAYS, 32, 16)), {}, np.array(self.tints)[mine], np.array(self.facts)[mine]
        for index, (point, normal) in enumerate(zip(points, normals)):
            key = (*(round(part, 4) for part in point), *(round(part, 1) for part in normal))
            if key not in known:
                known[key] = find_shade(tree, point, normal, fan, floor, backing, reach)
            tints[index] *= 1 if facts[index][2] else 1 - depth * known[key]
        pivot = self.pieces[piece]["pivot"] if piece else (0, 0, 0)
        return np.array(points) - pivot, np.array(normals), np.array(self.uvs)[mine], tints, facts


def remember(known, value):
    if value not in known:
        known.append(value)
    return known.index(value)
