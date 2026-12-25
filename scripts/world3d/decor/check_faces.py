"""Шукає дірки й вивернуті грані: світ малює лише лицьовий бік, тож промінь ззовні не має влучати у зворот.
Blender -b --factory-startup --python check_faces.py -- [набір …] [--home=structures] [--only=модель,…]
Друкує рядок опису моделі, з якого вийшла видима зворотна грань, і частку таких влучань."""
import importlib
import math
import random
import sys
from collections import Counter
from pathlib import Path

from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
WORDS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
HOME = HERE.parent / next((word[7:] for word in WORDS if word.startswith("--home=")), HERE.name)
sys.path[:0] = [str(HOME), str(HERE)]
from kit import Kit  # noqa: E402
from sets import SETS  # noqa: E402

# на дальніх рівнях щілина в кілька міліметрів уже не видна
LOOKS, ALLOWED = 6000, (0.0015, 0.003, 0.01)


class TracedKit(Kit):
    """Пам'ятає, який рядок намалював кожен трикутник."""
    def emit(self, *drawing, **options):
        frame, before = sys._getframe(1), len(self.points)
        while Path(frame.f_code.co_filename).name in ("kit.py", "bodies.py"):
            frame = frame.f_back
        super().emit(*drawing, **options)
        self.sources = getattr(self, "sources", []) + [f"{Path(frame.f_code.co_filename).name}:{frame.f_lineno}"] * ((len(self.points) - before) // 3)


def place_pieces(kit, share):
    spots = []
    for point, owner in zip(kit.points, kit.owners):
        if owner:
            piece = kit.pieces[owner]
            pivot = Vector(piece["pivot"])
            point = Matrix.Rotation(piece["limit"] * share, 3, piece["axis"].upper()) @ (Vector(point) - pivot) + pivot
        spots.append(Vector(point))
    return spots


def find_backs(kit, options, share, dice):
    points = place_pieces(kit, share)
    triangles = [(index, index + 1, index + 2) for index in range(0, len(points), 3)]
    tree, backs = BVHTree.FromPolygons(points, triangles), Counter()
    is_wall = options.get("backing") is not None
    # половина поглядів — за площею: велику грань із двох трикутників інакше майже не влучити
    areas = [(points[b] - points[a]).cross(points[c] - points[a]).length for a, b, c in triangles]
    for corner in dice.choices(triangles, k=LOOKS // 2) + dice.choices(triangles, areas, k=LOOKS // 2):
        target = sum((points[index] for index in corner), Vector()) / 3
        turn, up = dice.uniform(0, math.tau), dice.uniform(-0.3 if not options.get("floor", True) else 0.12, 1)
        way = Vector((math.sin(turn) * math.sqrt(1 - up * up), up, math.cos(turn) * math.sqrt(1 - up * up)))
        if is_wall:
            way.z = -abs(way.z)
        spot, normal, index, _ = tree.ray_cast(target + way * 6, -way)
        # тонкий аркуш має два лиця на одному місці — це не дірка
        if index is not None and normal.dot(way) < -0.02 and not any(near.dot(way) > 0.02 for _, near, _, _ in tree.find_nearest_range(spot, 0.0002)):
            backs[kit.sources[index]] += 1
    return backs


def check(name, make):
    lines, counts = [], []
    for level in range(3):
        kit = TracedKit(name, level)
        options = make(kit) or {}
        counts.append(len(kit.points) // 3)
        for share in (0, 1) if kit.pieces else (0,):
            backs = find_backs(kit, options, share, random.Random(7))
            if sum(backs.values()) > LOOKS * ALLOWED[level]:
                lines.append(f"  рівень {level}{' відкрито' if share else ''}: " + ", ".join(f"{source} {count / LOOKS:.1%}" for source, count in backs.most_common(6)))
    print("\n".join([f"{name}: {'є зворот' if lines else 'чисто'}, трикутників {counts}", *lines]), flush=True)


for chosen in [word for word in WORDS if not word.startswith("--")] or SETS:
    only = next((word[7:].split(",") for word in WORDS if word.startswith("--only=")), None)
    for model, make in importlib.import_module(chosen).MODELS.items():
        if not only or model in only:
            check(model, make)
