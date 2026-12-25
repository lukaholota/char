"""Нормалі кутів, поділ граней і запечене затінення променями."""
import math

from mathutils import Vector
from mathutils.geometry import tessellate_polygon


def find_corner_normal(corner, face, limit):
    """Велика грань переважує: площина лишається рівною, а світло перетікає лише на фасці."""
    total = Vector()
    for other in corner.link_faces:
        if other.normal.dot(face.normal) >= limit:
            total += other.normal * other.calc_area() * corner_angle(corner, other)
    return total.normalized() if total.length_squared > 1e-18 else face.normal


def corner_angle(corner, face):
    for loop in corner.link_loops:
        if loop.face == face:
            return loop.calc_angle()
    return 1.0


def split_face(spots, normal):
    if len(spots) == 3:
        return [(0, 1, 2)]
    if len(spots) == 4:
        return [(0, 1, 2), (0, 2, 3)] if (spots[0] - spots[2]).length <= (spots[1] - spots[3]).length else [(0, 1, 3), (1, 2, 3)]
    found = []
    for a, b, c in tessellate_polygon([spots]):
        side = (spots[b] - spots[a]).cross(spots[c] - spots[a])
        if side.length > 1e-10:
            found.append((a, b, c) if side.dot(normal) > 0 else (a, c, b))
    return found


def spread_rays(count):
    """Косинусний розподіл: прямий напрям важить більше за ковзний."""
    return [(math.sqrt(share) * math.cos(turn), math.sqrt(share) * math.sin(turn), math.sqrt(1 - share)) for share, turn in (((i + 0.5) / count, i * 2.399963) for i in range(count))]


def find_shade(tree, point, normal, fan, floor, backing, reach):
    across = normal.orthogonal().normalized()
    upward = normal.cross(across)
    start, total = point + normal * 0.004, 0.0
    for x, y, z in fan:
        way = across * x + upward * y + normal * z
        far = tree.ray_cast(start, way, reach)[3]
        if floor and way.y < -1e-4:
            down = start.y / -way.y
            far = down if far is None or down < far else far
        if backing is not None and way.z > 1e-4:
            back = (backing - start.z) / way.z
            far = back if far is None or back < far else far
        if far is not None and far < reach:
            total += 1 - max(0.0, far) / reach
    return total / len(fan)
