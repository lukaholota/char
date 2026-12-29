"""Печера: пласти двох порід, осип, натічні форми, сіль і друзи. Довжини в метрах, лице на −Z, низ на y = 0.
Пласти й виступи заходять спиною у схил, тож задніх граней у них немає."""
import math

import bmesh
from mathutils import Matrix, Vector, geometry, noise

from kit import bevel_sharp, map_box

DRIPSTONE, TURQUOISE = (1.12, 1.03, 0.94), (0.34, 0.72, 0.8)
# Верх солі сухий і тепліший, злам темний, а тонкий край просвічує холодним. Це денний тон: світліший верх під сонцем суцільно білий.
# Під землею сцена бере білу барву, і сіль стає вдвічі світлішою — врівень із соляною підлогою.
SALT, SALT_BREAK, SALT_EDGE, SALT_DYE = (0.66, 0.6, 0.56), (0.24, 0.26, 0.29), (0.76, 0.85, 0.9), (0.5, 0.5, 0.5)


def use_rock(kit, tone=1.0, spread=0.14, wear=0.35):
    by = tone * kit.between(1 - spread, 1 + spread)
    kit.use("rock", (by * kit.between(0.98, 1.08), by, by * kit.between(0.9, 1.0)), wear=wear)


def use_salt(kit, tone=1.0, wear=0.3):
    by = tone * kit.between(0.88, 1.08)
    kit.use("salt", tuple(part * by for part in SALT), wear=wear, dyed=True)


def blend_salt(start, end, share):
    return tuple(one + (other - one) * share for one, other in zip(start, end))


def break_off(kit, center, size, bevel=0.03, turn=None, is_seated=False):
    """Кутаста брила: опукла оболонка. Перші вісім точок — збиті кути бруса, тож розмір тримається і на грубих рівнях.
    Осіла брила вужчає догори: інакше вона стоїть на вістрі, наче перевернута."""
    spots = [Vector([side * kit.between(0.34, 1) for side in (x, y, z)]) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for _ in range(9):
        way = Vector([kit.between(-1, 1) for _ in range(3)])
        spots.append(way / max(0.2, (sum(abs(part) ** 3 for part in way)) ** (1 / 3)) * kit.between(0.8, 1))
    if is_seated:
        spots = [Vector((x * (0.72 - 0.2 * y), y, z * (0.72 - 0.2 * y))) if y > 0 else Vector((math.copysign(max(abs(x), 0.8), x), y, math.copysign(max(abs(z), 0.8), z))) for x, y, z in spots]
    spin, grain = turn if turn is not None else kit.between(0, math.tau), (kit.between(0, 2), kit.between(0, 2))
    if not kit.is_kept:
        return
    mesh = bmesh.new()
    for spot in spots[: kit.pick(17, 12, 8)]:
        mesh.verts.new([part * full / 2 for part, full in zip(spot, size)])
    made = bmesh.ops.convex_hull(mesh, input=mesh.verts)
    bmesh.ops.delete(mesh, geom=[item for item in {*made["geom_interior"], *made["geom_unused"]} if isinstance(item, bmesh.types.BMVert)], context="VERTS")
    if kit.level == 0:
        bmesh.ops.dissolve_limit(mesh, angle_limit=math.radians(14), verts=mesh.verts, edges=mesh.edges)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    worn = bevel_sharp(mesh, min(bevel, min(size) * 0.12) if kit.level == 0 else 0, 24)
    # фаски двох близьких ребер заходять одна за одну вивернутою волосинкою
    bmesh.ops.remove_doubles(mesh, verts=mesh.verts, dist=0.01 if kit.level == 0 else 0)
    kit.emit(mesh, {face for face in worn if face.is_valid}, map_box(0, grain), Matrix.Translation(center) @ Matrix.Rotation(spin, 4, "Y"), smooth=20)


def drip(kit, spot, high, wide, tip=0.25, skirt=0.16, lean=(0.0, 0.0), sides=15, profile=None):
    """Натічна форма: шар за шаром сповзає вниз і застигає напливами. tip — тупість вершини; profile(частка) міняє весь обрис."""
    seed, grain = kit.between(0, 40), (kit.between(0, 2), kit.between(0, 2))
    if not kit.is_kept:
        return
    rings, sides = max(4, round(high * kit.pick(13, 5, 2.2))), max(5, round(sides * kit.pick(1, 0.6, 0.4)))
    skirt = skirt if kit.level < 2 else 0
    mesh, rows = bmesh.new(), []

    def find_reach(share, turn):
        round_ = Vector((math.sin(turn), 0, math.cos(turn)))
        body = profile(share) if profile else tip * (1 - share ** 6) ** 0.5 + (1 - tip) * (1 - share) ** 1.7
        fold = (share * high * 3.1 + noise.noise(round_ * 1.3 + Vector((seed, 0, 0))) * 0.9) % 1
        lobes = 1 + 0.26 * noise.noise(round_ * 1.5 + Vector((seed, share * high * 0.7, 0))) + 0.12 * noise.noise(round_ * 4 + Vector((seed, share * high * 0.35, 9)))
        return body * lobes * (1 + skirt * (1 - fold) ** 2), fold

    for row in range(rings + 1):
        share = row / rings
        sway = Vector((noise.noise((seed, share * high * 0.8, 0)), 0, noise.noise((seed, 5, share * high * 0.8)))) * wide * 0.22 * share + Vector((lean[0], 0, lean[1])) * share
        turns = [side / sides * math.tau for side in range(sides)]
        reaches = [find_reach(share, turn) for turn in turns]
        rows.append([(mesh.verts.new(Vector(spot) + sway + Vector((math.sin(turn) * reach * wide / 2, share * high - (0.12 if row == 0 else 0), math.cos(turn) * reach * wide / 2))), fold) for turn, (reach, fold) in zip(turns, reaches)])
    uvs, girth = {}, math.pi * wide
    for row in range(rings):
        for side in range(sides):
            after = (side + 1) % sides
            face = mesh.faces.new((rows[row][side][0], rows[row][after][0], rows[row + 1][after][0], rows[row + 1][side][0]))
            uvs[face] = [(across / sides * girth + grain[0], up / rings * high + grain[1]) for across, up in ((side, row), (side + 1, row), (side + 1, row + 1), (side, row + 1))]
    worn = {vertex: max(0, 1 - fold / 0.6) for ring in rows for vertex, fold in ring}
    top = mesh.faces.new([vertex for vertex, _ in rows[-1]])
    uvs[top] = [(math.sin(side / sides * math.tau) * 0.1 + grain[0], math.cos(side / sides * math.tau) * 0.1 + grain[1]) for side in range(sides)]
    kit.emit(mesh, worn, lambda face: uvs[face], Matrix.Identity(4), smooth=62)


def grow_prism(kit, spot, way, high, radius, tone):
    """Кристал виростає з друзи: темний густий корінь, світле скошене вістря."""
    corners = [((side + kit.between(-0.2, 0.2)) / 6) * math.tau for side in range(6)]
    tip = (kit.between(-0.45, 0.45) * radius, kit.between(-0.45, 0.45) * radius)
    if not kit.is_kept:
        return
    turn = Vector((0, 1, 0)).rotation_difference(Vector(way)).to_matrix().to_4x4()
    marks = [(-0.12, 0.8), (0.4, 0.94), (0.8, 1.0)] if kit.level < 2 else [(-0.12, 0.85), (0.8, 1.0)]
    with kit.at():
        kit.place = kit.place @ Matrix.Translation(spot) @ turn
        kit.use("crystal", lambda at: tuple(part * tone * (0.42 + 1.05 * at.y / high) for part in TURQUOISE), glow=0.2, wear=0, dyed=True)
        for index in range(len(marks)):
            mesh = bmesh.new()
            low = [mesh.verts.new((math.sin(at) * radius * marks[index][1], marks[index][0] * high, math.cos(at) * radius * marks[index][1])) for at in corners]
            if index == len(marks) - 1:
                peak = mesh.verts.new((tip[0], high, tip[1]))
                for side in range(6):
                    mesh.faces.new((low[side], low[(side + 1) % 6], peak))
            else:
                share, reach = marks[index + 1]
                above = [mesh.verts.new((math.sin(at) * radius * reach, share * high, math.cos(at) * radius * reach)) for at in corners]
                for side in range(6):
                    mesh.faces.new((low[side], low[(side + 1) % 6], above[(side + 1) % 6], above[side]))
            kit.emit(mesh, set(), map_box(1, (0, 0)), Matrix.Identity(4), smooth=5)


# Обрис пласта знизу вгору: (частка товщини, підйом, відступ у схил). Верх скошений за схилом: рівна поличка вище за лампу лишалася б чорною смугою.
STRATUM = {0: [(0, 0, 0.6), (0, 0, 0.1), (0.2, 0, 0), (0.62, 0, 0.02), (0.92, 0, 0.07), (1, 0.05, 0.2), (1, 0.36, 0.62)], 1: [(0, 0, 0.5), (0.08, 0, 0), (0.86, 0, 0.02), (1, 0.3, 0.55)], 2: [(0, 0, 0.4), (0.1, 0, 0), (1, 0.24, 0.5)]}


def lay_strata(kit, wide, tall, strata, lean, bend):
    """Суцільна скеля, а з неї випинаються пласти: (середина, висота, довжина, товщина, виступ). Кожен вигнутий по-своєму й тоншає, а кінці тонуть у скелі."""
    seed = kit.between(0, 90)

    def find_rock(x, y):
        fade = (abs(x) / (wide / 2)) ** 5 * 0.55
        return lean(y) + noise.noise((x * 0.7, y * 0.6, seed)) * 0.34 + noise.noise((x * 2.3, y * 2, seed)) * 0.14 + fade

    def emit_rows(rows):
        mesh = bmesh.new()
        grid = [[mesh.verts.new(spot) for spot in row] for row in rows]
        for low, high in zip(grid, grid[1:]):
            for side in range(len(low) - 1):
                mesh.faces.new((low[side], high[side], high[side + 1], low[side + 1]))
        kit.emit(mesh, set(), map_box(0, grain), Matrix.Identity(4), smooth=32)

    use_rock(kit, 0.88)
    grain = (kit.between(0, 2), kit.between(0, 2))
    columns, rises = kit.pick(16, 8, 3), kit.pick(max(4, round(tall * 2.6)), max(2, round(tall * 1.2)), 1)
    along = [column / columns * wide - wide / 2 for column in range(columns + 1)]
    levels = [(-0.1, 0.5)] + [(rise / rises * (tall + 0.1) - 0.1, 0) for rise in range(rises + 1)] + [(tall + 0.25, 0.6)]
    emit_rows([[Vector((x, y + bend(x), find_rock(x, min(y, tall)) + back)) for x in along] for y, back in levels])

    for middle, base, length, thick, out in strata:
        use_rock(kit)
        own, grain = kit.between(0, 90), (kit.between(0, 2), kit.between(0, 2))
        tilt, arc, skew = kit.between(-0.1, 0.1), kit.between(-0.2, 0.2), kit.between(-0.5, 0.5)

        def find_spot(share, part, lift, back):
            x = middle + share * length / 2 + (part - 0.5) * thick * skew
            taper = 1 - abs(share) ** 3
            high = thick * (0.3 + 0.7 * taper) * (1 + 0.6 * noise.noise((x * 1.1, own, 3)))
            y = base + bend(x) + tilt * share + arc * share * share + noise.noise((x * 1.2, own, 7)) * 0.12 + (part - 0.5) * high
            push = out * taper * (1 + 0.9 * noise.noise((x * 1.5, own, 11))) - 0.22 * (1 - taper)
            rough = noise.noise((x * 2.9, y * 2.3, own)) * 0.13
            return Vector((x, y + lift * (0.4 + 0.6 * taper), find_rock(x, base) - push + rough + back))

        columns = kit.pick(max(6, round(length * 4)), max(3, round(length * 1.8)), 2)
        emit_rows([[find_spot(column / columns * 2 - 1, *step) for column in range(columns + 1)] for step in STRATUM[kit.level]])


def scatter_foot(kit, wide, count, line):
    for index in range(count):
        use_rock(kit)
        size = kit.between(0.22, 0.62)
        with kit.upto(2 if index % 2 == 0 else 1):
            break_off(kit, ((index + 0.5) / count * wide - wide / 2 + kit.between(-0.2, 0.2), size * 0.08, line - kit.between(-0.1, 0.16)), (size * 1.45, size * 0.95, size * 1.1), is_seated=True)


def make_strata(kit):
    strata = [(-0.25, 0.42, 3.6, 0.86, 0.36), (0.9, 0.78, 2.1, 0.5, 0.24), (-0.85, 1.2, 2.2, 0.3, 0.18), (0.4, 1.46, 3.1, 0.66, 0.4), (-0.6, 1.84, 2.7, 0.24, 0.2),
              (-0.2, 2.3, 3.5, 0.52, 0.34), (0.95, 2.26, 2.0, 0.28, 0.22), (0.3, 2.82, 3.3, 0.34, 0.22), (-0.8, 3.06, 2.3, 0.44, 0.34), (0.3, 3.48, 3.2, 0.7, 0.4), (-0.55, 3.84, 2.7, 0.3, 0.22)]
    lay_strata(kit, 4.2, 4.0, strata, lambda y: -0.5 + 0.24 * y, lambda x: 0.07 * x + 0.24 * math.sin(x * 0.85 + 0.7))
    scatter_foot(kit, 3.8, 6, -0.72)
    return {"floor": True}


def make_ledge(kit):
    strata = [(-0.1, 0.24, 2.7, 0.34, 0.3), (0.12, 0.58, 2.7, 0.52, 0.46), (-0.45, 0.88, 2.0, 0.2, 0.24), (0.1, 1.04, 2.5, 0.28, 0.26)]
    lay_strata(kit, 3.2, 1.2, strata, lambda y: -0.3 + 0.1 * y, lambda x: -0.06 * x + 0.16 * math.sin(x * 1.1 + 2))
    return {"floor": True}


def make_heap(kit):
    use_rock(kit, 0.85)
    break_off(kit, (0, 0.04, 0), (1.9, 0.42, 1.15), turn=0)
    sizes = [1.0, 0.78, 0.72, 0.62, 0.56, 0.5, 0.46, 0.42, 0.38, 0.34, 0.3, 0.27, 0.24, 0.22, 0.2, 0.18, 0.17, 0.16, 0.15, 0.14]
    for index, size in enumerate(sizes):
        turn, out = index * 2.4 + kit.between(-0.3, 0.3), min(1.0, 0.12 + math.sqrt(index / len(sizes)))
        spot = (math.sin(turn) * out * 0.88, size * 0.06 + 0.36 * (1 - out) ** 0.8, math.cos(turn) * out * 0.52)
        use_rock(kit)
        with kit.upto(2 if index < 8 else 1 if index < 14 else 0):
            break_off(kit, spot, (size * kit.between(1, 1.3), size * kit.between(0.6, 0.85), size), is_seated=True)


def use_drip(kit, tone=1.0):
    by = tone * kit.between(0.92, 1.08)
    kit.dye = DRIPSTONE
    kit.use("rock", tuple(part * by for part in DRIPSTONE), wear=0.55, dyed=True)


def make_stalagmite(kit):
    use_drip(kit)
    drip(kit, (0.02, 0, 0.0), 2.2, 0.72, tip=0.3, lean=(0.05, -0.03), sides=18)
    for x, z, high, wide in ((0.27, 0.12, 1.25, 0.46), (-0.26, 0.14, 0.72, 0.46), (-0.08, -0.3, 0.42, 0.42), (0.24, -0.24, 0.24, 0.36)):
        use_drip(kit, 0.95)
        drip(kit, (x, 0, z), high, wide, tip=0.42, lean=(x * 0.2, z * 0.2), sides=13)


def make_stalactite(kit):
    with kit.at(y=2.2, roll=math.pi):
        for x, z, high, wide in ((0, 0, 2.15, 0.62), (0.26, 0.1, 1.2, 0.4), (-0.24, 0.16, 0.85, 0.4), (-0.12, -0.27, 0.62, 0.34), (0.2, -0.24, 0.36, 0.3)):
            use_drip(kit)
            drip(kit, (x, 0, z), high, wide, tip=0.1, skirt=0.1, sides=15 if high > 1.5 else 11)


def find_column_reach(share):
    """Верх замкнений: коли склепіння сховано, камера згори бачить його, і відкритий край читався порожньою трубою."""
    return (0.5 + 0.62 * abs(share * 2 - 1.15) ** 2.6) * max(0.04, min(1, (1 - share) / 0.07)) ** 0.5


def make_column(kit):
    use_drip(kit)
    drip(kit, (0, 0, 0), 3.45, 1.15, skirt=0.1, sides=31, profile=find_column_reach)
    for x, z, high, wide in ((0.42, 0.2, 0.9, 0.55), (-0.4, 0.26, 0.5, 0.5), (-0.1, -0.46, 0.34, 0.5)):
        use_drip(kit, 0.95)
        drip(kit, (x, 0, z), high, wide, tip=0.4, sides=12)
    with kit.at(y=3.4, roll=math.pi):
        for x, z, high in ((0.44, 0.15, 0.9), (-0.38, -0.2, 0.6), (0.05, 0.45, 0.45)):
            use_drip(kit)
            drip(kit, (x, 0, z), high, 0.38, tip=0.1, skirt=0.1, sides=10)


def make_curtain(kit):
    seed = kit.between(0, 40)

    def find_spot(across, along):
        x = (across - 0.5) * 2.2
        high = 1.15 + 0.7 * noise.noise((x * 1.2 + seed, 0, 0)) + 0.35 * noise.noise((x * 4.5 + seed, 3, 0))
        return Vector((x, 2.2 - along * high, (0.16 * math.sin(x * 4.4 + 0.5) + 0.05 * math.sin(x * 11)) * (0.35 + 0.65 * along)))

    use_drip(kit)
    kit.sheet(34, 7, find_spot, edge=0.05)
    kit.sheet(34, 7, lambda across, along: find_spot(1 - across, along) - Vector((0, 0, 0.05)))
    with kit.at(y=2.2, roll=math.pi):
        for x, high in ((-0.95, 1.5), (-0.3, 0.8), (0.42, 1.7), (1.0, 1.0)):
            use_drip(kit)
            drip(kit, (x, 0, 0.1 * math.sin(x * 9)), high, 0.3, tip=0.12, skirt=0.1, sides=10)


def lay_scab(kit, x, z, wide, high, rings, sides, lift_to=0.0):
    """Плаский наплив солі: рваний край тоне в ґрунті, а поверхня береться пухирями."""
    seed, turn, grain = kit.between(0, 60), kit.between(0, math.tau), (kit.between(0, 2), kit.between(0, 2))
    if not kit.is_kept:
        return

    def find_spot(share, at):
        flat = Vector((math.sin(at), 0, math.cos(at)))
        reach = wide / 2 * share * (1 + 0.42 * noise.noise(flat * 1.4 + Vector((seed, 0, 0))) + 0.2 * noise.noise(flat * 4 + Vector((seed, 5, 0))))
        spot = flat * reach
        blister = 0.5 + 0.5 * noise.noise(spot * 5.5 + Vector((seed, 1, 0))) + 0.4 * noise.noise(spot * 13 + Vector((seed, 2, 0)))
        lift = high * (0.35 + blister) * (1 - share ** 5) - 0.13 * share ** 8
        return Matrix.Rotation(turn, 4, "Y") @ Vector((spot.x, lift, spot.z)) + Vector((x, lift_to, z))

    mesh = bmesh.new()
    peak = mesh.verts.new(find_spot(0, 0))
    rows = [[mesh.verts.new(find_spot((ring + 1) / rings, side / sides * math.tau)) for side in range(sides)] for ring in range(rings)]
    for side in range(sides):
        after = (side + 1) % sides
        mesh.faces.new((peak, rows[0][side], rows[0][after]))
        for near, far in zip(rows, rows[1:]):
            mesh.faces.new((near[side], far[side], far[after], near[after]))
    kit.emit(mesh, set(), map_box(1, grain), Matrix.Identity(4), smooth=38)


SHORE_SLOPE = 0.34


def lay_rim(kit, wide, deep, high, columns, rows):
    """Наросла облямівка: на суходолі й на кінцях сходить нанівець, тож сусідні зливаються без шва, а мокрий бік іде під воду. Лежить на схилі, вода з боку +Z."""
    seed, grain = kit.between(0, 60), (kit.between(0, 2), kit.between(0, 2))

    def find_spot(along, across):
        x = along * wide / 2
        fade = min(1, 1.6 * math.cos(along * math.pi / 2)) ** 0.8
        # Язики різної ширини: широкі хвилі задають обрис, дрібні лише щербять його. Рівний дрібний крок читався гребінцем.
        reach = deep * (0.42 + 0.58 * fade) * (0.74 + 0.62 * noise.noise((x * 1.15, seed, 0)) + 0.3 * noise.noise((x * 2.7, seed, 4)) * abs(math.sin(x * 1.7 + seed)) + 0.05 * noise.noise((x * 9, seed, 6)))
        z = -reach + across * (reach + deep * (0.2 + 0.26 * fade)) + 0.06 * noise.noise((x * 3, seed, 8))
        rise = (across / 0.66) ** 1.7 if across < 0.66 else math.cos((across - 0.66) / 0.34 * math.pi / 2)
        lumps = 0.34 * noise.noise((x * 3.4, z * 3.4, seed)) + 0.3 * noise.noise((x * 8, z * 8, seed)) + 0.16 * noise.noise((x * 17, z * 17, seed))
        edge = max(abs(along), abs(across * 2 - 1))
        return Vector((x, -SHORE_SLOPE * z + high * rise * fade * (1 + lumps) - 0.06 * edge ** 9, z))

    mesh = bmesh.new()
    grid = [[mesh.verts.new(find_spot(column / columns * 2 - 1, row / rows)) for column in range(columns + 1)] for row in range(rows + 1)]
    for near, far in zip(grid, grid[1:]):
        for side in range(columns):
            mesh.faces.new((near[side], far[side], far[side + 1], near[side + 1]))
    kit.emit(mesh, set(), map_box(1, grain), Matrix.Identity(4), smooth=70)


def make_salt(kit):
    """Кірка вздовж води: суха зверху світліша, темна від вологи знизу. Брил у ній немає: у кожному модулі вони повторювалися б низкою."""
    def find_tint(spot):
        dry = min(1, max(0, (spot.y + SHORE_SLOPE * spot.z * 0.5 + 0.03 + 0.05 * noise.noise(spot * 4)) / 0.13))
        # Темніє лише мокрий бік: на суходолі темний край лягав смугою вздовж усього валу.
        dry = max(dry, min(1, -spot.z / 0.24))
        thin = max(0, 1 - abs(dry - 0.72) / 0.2) * 0.6
        return blend_salt(blend_salt(SALT_BREAK, SALT, dry * dry * (3 - 2 * dry)), SALT_EDGE, thin)

    kit.dye = SALT_DYE
    kit.use("salt", find_tint, wear=0, dyed=True)
    lay_rim(kit, 1.9, 0.95, 0.15, kit.pick(26, 14, 6), kit.pick(12, 7, 3))
    for index in range(7):
        x, z = kit.between(-0.7, 0.7), -kit.between(0.45, 0.7)
        use_salt(kit, 1.0, wear=0)
        with kit.upto(0):
            lay_scab(kit, x, z, kit.between(0.12, 0.34), kit.between(0.015, 0.035), 2, 8, lift_to=-SHORE_SLOPE * z)


def make_crystals(kit):
    kit.dye = TURQUOISE
    druse = Vector((1.15, 0.5, 1.05))
    use_rock(kit, 0.9)
    break_off(kit, (0, 0.1, 0), (1.25, 0.62, 1.1), turn=0)
    for index in range(7):
        use_rock(kit)
        size = kit.between(0.22, 0.42)
        break_off(kit, (math.sin(index * 0.9) * 0.52, size * 0.22, math.cos(index * 0.9) * 0.47), (size * 1.2, size * 0.8, size))
    for index in range(26):
        lean = 0.08 if index == 0 else 0.18 + 1.05 * math.sqrt(index / 26) + kit.between(-0.08, 0.08)
        turn = index * 2.4 + kit.between(-0.25, 0.25)
        way = Vector((math.sin(turn) * math.sin(lean), math.cos(lean), math.cos(turn) * math.sin(lean)))
        high = (1.5 if index == 0 else (1.15 - 0.68 * math.sqrt(index / 26)) * kit.between(0.6, 1.1))
        spot = Vector((way.x * druse.x * 0.42, 0.1 + way.y * druse.y * 0.42, way.z * druse.z * 0.42))
        with kit.upto(2 if index < 12 else 1 if index < 19 else 0):
            grow_prism(kit, spot, way, high, high * kit.between(0.085, 0.135), kit.between(0.82, 1.15))


# За цим зсувом шейдер (isSaltPlate) упізнає плиту й малює її, як підлогу, за місцем у світі. Далі 32 м розгортка не вміщується в пакет.
PLATE_MARK = (30, 30)
# Уламки плити: (x, z) за годинниковою стрілкою, якщо дивитися згори. Лінія злому — з боку −Z, поміж уламками тріщини 2–4 см.
PLATE = (
    [(-1.7, -0.62), (-1.34, -0.98), (-0.86, -0.9), (-0.52, -1.3), (-0.3, -0.42), (-0.62, 0.3), (-1.38, 0.52)],
    [(-0.48, -1.31), (0.12, -1.4), (0.34, -1.12), (0.86, -1.2), (0.72, -0.5), (0.18, -0.2), (-0.26, -0.44)],
    [(0.9, -1.2), (1.22, -0.86), (1.7, -0.74), (1.52, 0.36), (0.94, 0.66), (0.24, -0.18), (0.76, -0.49)],
    [(-0.59, 0.32), (-0.27, -0.4), (0.18, -0.16), (0.9, 0.68), (0.5, 1.26), (-0.36, 1.4), (-1.0, 0.9), (-1.36, 0.55)],
)


def find_way_out(spot, sides):
    """Куди від точки краю назовні: на розі — порівну між обома сторонами. Обрис обходить за годинниковою стрілкою, як дивитися згори."""
    at, way = Vector((spot.x, spot.z, 0)), Vector()
    for start, end in sides:
        near = start.lerp(end, min(1, max(0, geometry.intersect_point_line(at, start, end)[1])))
        if (at - near).length < 0.002:
            along = (end - start).normalized()
            way += Vector((along.y, 0, -along.x))
    return way.normalized()


def make_plate(kit):
    """Соляна плита: злам із боку −Z вищий на 3–5 см, а далі й на кінцях вона полого тоне в підлозі — сусідні зливаються в один уступ.
    Край сходить у підлогу полого, у межах згладжування: крутіша фаска з тіньового боку читалася б чорною рамкою."""
    kit.dye = (1, 1, 1)
    seed = kit.between(0, 60)

    def find_top(x, z):
        ends = 1 - max(0, (abs(x) - 0.7) / 1.0) ** 1.5
        return 0.047 * ends * (1 - (z + 1.3) / 2.1) - 0.004 + 0.011 * noise.noise((x * 1.7, z * 1.7, seed)) + 0.006 * noise.noise((x * 5, z * 5, seed))

    def find_tint(spot):
        deep = min(1, max(0, (find_top(spot.x, spot.z) - spot.y - 0.006) / 0.02))
        return (1 - 0.15 * deep,) * 3

    for outline in PLATE:
        sides = [(Vector((*start, 0)), Vector((*end, 0))) for start, end in zip(outline, outline[1:] + outline[:1])]
        tilt = (kit.between(-0.006, 0.006), kit.between(-0.004, 0.004))
        kit.use("salt", find_tint, wear=0, dyed=True)
        mesh = bmesh.new()
        mesh.faces.new([mesh.verts.new((x, 0, z)) for x, z in outline])
        bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
        if mesh.faces[:][0].normal.y < 0:
            bmesh.ops.reverse_faces(mesh, faces=mesh.faces)
        step = kit.pick(0.6, 1.9, 9)
        for axis in (0, 2):
            for index in range(-4, 5):
                normal, point = [0, 0, 0], [0, 0, 0]
                normal[axis], point[axis] = 1, (index + 0.31) * step
                bmesh.ops.bisect_plane(mesh, geom=[*mesh.verts, *mesh.edges, *mesh.faces], plane_co=point, plane_no=normal)
        worn = set()
        if kit.level == 0:
            worn = set(bmesh.ops.inset_region(mesh, faces=mesh.faces[:], thickness=0.03, use_even_offset=True, use_boundary=True)["faces"])
        rim = {vertex for edge in mesh.edges if edge.is_boundary for vertex in edge.verts}
        for vertex in mesh.verts:
            x, z = vertex.co.x, vertex.co.z
            vertex.co.y = find_top(x, z) + tilt[0] * x + tilt[1] * z - (0.009 if vertex in rim and kit.level == 0 else 0)
        if kit.level < 2:
            skirt = bmesh.ops.extrude_edge_only(mesh, edges=[edge for edge in mesh.edges if edge.is_boundary])["geom"]
            for vertex in skirt:
                if isinstance(vertex, bmesh.types.BMVert):
                    vertex.co += find_way_out(vertex.co, sides) * 0.22 * (1 + kit.pick(0.5, 0, 0) * noise.noise(vertex.co * 6)) - Vector((0, 0.07, 0))
        kit.emit(mesh, worn, map_box(1, PLATE_MARK), Matrix.Identity(4), smooth=26)


MODELS = {
    "rockStrata": make_strata,
    "rockLedge": make_ledge,
    "rockHeap": make_heap,
    "stalagmite": make_stalagmite,
    "stalactite": make_stalactite,
    "caveColumn": make_column,
    "dripstoneCurtain": make_curtain,
    "saltGrowth": make_salt,
    "saltPlate": make_plate,
    "crystalCluster": make_crystals,
}
