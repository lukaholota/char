"""Тесаний камінь муру: закрите тіло зі збитими ребрами й відколами.
Мур тягнеться вздовж X, лице на −Z. Наскрізний камінь має товщину муру 1: рушій розтягує його вздовж Z."""
import math

import bmesh
from mathutils import Matrix, Vector, noise

from kit import bevel_sharp, map_box

THROUGH = 0.555


def rect(left, bottom, right, top):
    return [(left, bottom), (right, bottom), (right, top), (left, top)]


def use_stone(kit, tone=1.0, wear=0.0, layer="hewn"):
    """Барву дає мур поруч, тож тут лише затемнення: жоден камінь не світліший за нього."""
    by = tone * kit.between(0.9, 1)
    kit.dye = (1, 1, 1)
    kit.use(layer, (by, by, by), wear=wear, dyed=True)


def hew(kit, outline, front=-THROUGH, rear=THROUGH, chamfer=0.018, pitch=0.014, chips=2, splay=0.0, splayed=0, hidden=(), slope=None):
    """Контур у площині XY проти годинникової, видавлений від front до rear.
    chips — скільки кутів відбито; splay — широка фаска вздовж бока splayed; hidden — боки в тілі муру; slope(x, y, z) → y зминає верх."""
    shift, grain = Vector([kit.between(0, 40) for _ in range(3)]), (kit.between(0, 1.4), kit.between(0, 1.4))
    ragged = chamfer * kit.between(0.75, 1.3)
    breaks = [(kit.dice.randrange(len(outline)), kit.dice.random() < 0.5, kit.between(0.035, 0.085), [kit.between(0.35, 1) for _ in range(3)]) for _ in range(chips)]
    if not kit.is_kept:
        return
    mesh, count = bmesh.new(), len(outline)
    near, far = ([mesh.verts.new((x, y, z)) for x, y in outline] for z in (front, rear))
    mesh.faces.new(near[::-1])
    mesh.faces.new(far)
    walls = [mesh.faces.new((near[index], near[(index + 1) % count], far[(index + 1) % count], far[index])) for index in range(count)]
    mesh.normal_update()
    if splay and kit.level < 2:
        edges = [edge for edge in walls[splayed].edges if abs(edge.verts[0].co.z - edge.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(mesh, geom=edges, offset=splay, offset_type="OFFSET", segments=1, profile=0.5, affect="EDGES")
    if hidden:
        middle = Vector((sum(x for x, _ in outline) / count, sum(y for _, y in outline) / count, 0))
        ways = [outward(outline, index) for index in hidden]
        bmesh.ops.delete(mesh, geom=[face for face in mesh.faces if any(face.normal.dot(way) > 0.98 and (face.calc_center_median() - middle).dot(way) > 0 for way in ways)], context="FACES_ONLY")
    worn = bevel_sharp(mesh, ragged if kit.level < 2 else 0, 40)
    if kit.level == 0:
        mesh.normal_update()
        for face in [face for face in mesh.faces if face not in worn and len(face.verts) == 4 and face.calc_area() > 0.02]:
            swell(mesh, face, pitch, shift)
    if kit.level < 2:
        for corner, is_front, deep, way in breaks[: None if kit.level == 0 else 1]:
            chip(mesh, Vector((*outline[corner], front if is_front else rear)), middle_of(outline, (front + rear) / 2), deep, way)
    if kit.level == 0:
        for vertex in mesh.verts:
            vertex.co += noise.noise_vector(vertex.co * 6 + shift) * pitch * 0.45
    if slope:
        for vertex in mesh.verts:
            vertex.co.y = slope(*vertex.co)
    worn = {face for face in worn if face.is_valid}
    kit.emit(mesh, worn, map_box(0, grain), Matrix.Identity(4), smooth=46)


def middle_of(outline, z):
    return Vector((sum(x for x, _ in outline) / len(outline), sum(y for _, y in outline) / len(outline), z))


def outward(outline, index):
    start, end = Vector(outline[index]), Vector(outline[(index + 1) % len(outline)])
    way = (end - start).normalized()
    return Vector((way.y, -way.x, 0))


def swell(mesh, face, pitch, shift):
    """Лице сколоте від країв до середини: нерівна опуклість, а не плитка."""
    normal, corners = face.normal.copy(), [corner.co.copy() for corner in face.verts]
    center = face.calc_center_median()
    short, long = sorted(((corners[1] - corners[0]).length, (corners[2] - corners[1]).length))
    if long < 0.12:
        return
    inner = bmesh.ops.inset_region(mesh, faces=[face], thickness=min(0.05, short * 0.24), use_even_offset=True)
    if not inner["faces"] or not face.is_valid:
        return
    for vertex in face.verts:
        vertex.co += normal * pitch * (0.6 + noise.noise(vertex.co * 9 + shift))
        vertex.co += noise.noise_vector(vertex.co * 13 + shift).cross(normal) * 0.022
    peak = bmesh.ops.poke(mesh, faces=[face])["verts"][0]
    peak.co = center + normal * pitch * (1.2 + noise.noise(center * 7 + shift)) + noise.noise_vector(center * 5 + shift).cross(normal) * short * 0.35


def chip(mesh, corner, middle, deep, way):
    """Відбитий кут: площина, нахилена випадково, зрізає його, а зріз закриває нова грань."""
    normal = Vector([part * (1 if at > center else -1) for part, at, center in zip(way, corner, middle)]).normalized()
    cut = bmesh.ops.bisect_plane(mesh, geom=[*mesh.verts, *mesh.edges, *mesh.faces], plane_co=corner - normal * deep, plane_no=normal, clear_outer=True)["geom_cut"]
    filled = bmesh.ops.holes_fill(mesh, edges=[item for item in cut if isinstance(item, bmesh.types.BMEdge) and item.is_boundary], sides=0)["faces"]
    mesh.normal_update()
    for face in filled:
        if face.normal.dot(normal) < 0:
            face.normal_flip()


def lay_course(kit, left, right, bottom, top, lengths, front, rear, **options):
    """Ряд каменів різної довжини без щілин по краях."""
    total, at = sum(lengths), left
    for length in lengths:
        after = at + length / total * (right - left)
        use_stone(kit)
        hew(kit, rect(at + 0.002, bottom + 0.002, after - 0.002, top - 0.002), front, rear, **options)
        at = after


def bend_arc(center, radius, turn):
    return math.sin(turn) * radius, center + math.cos(turn) * radius
