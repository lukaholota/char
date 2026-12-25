"""Руїна й печера: обламаний мур, купа з підошвою, колона, натічні групи. Довжини в метрах, лице на −Z."""
import math

import bmesh
from mathutils import Matrix, Vector, noise

from cave import break_off, drip, lay_strata, use_drip, use_rock
from kit import map_box
from masonry import THROUGH, hew, rect, use_stone
from fortress import find_arch, lay_voussoir

ROW = 0.30


def break_row(kit, left, right, bottom, top=None, depth=(0, 0)):
    """Рештки ряду: вільний камінь відбитий сильніше, а товщина муру обсипалася."""
    use_stone(kit)
    front, rear = (THROUGH - part for part in depth)
    hew(kit, rect(left, bottom + 0.004, right - 0.004, (bottom + ROW if top is None else top) - 0.004), -front, rear, chamfer=0.026, pitch=0.022, chips=3)


def make_toothing(kit):
    """Прямий злам 1,5 м: мур іде до −X, зуби рядів стирчать у +X. Стає сам на себе."""
    for row, reach in enumerate((0.34, 0.1, 0.46, 0.2, 0.05)):
        break_row(kit, -0.04, reach + kit.between(-0.03, 0.03), row * ROW, depth=(kit.between(0, 0.08), kit.between(0, 0.08)))
    return {"floor": False}


def make_slope(kit):
    """Скіс 1,5 м: мур сходить нанівець уступами, на них лежать збиті камінці."""
    for row, reach in enumerate((1.72, 1.36, 0.92, 0.6, 0.24)):
        at = -0.04
        while at < reach - 0.05:
            after = min(reach, at + kit.between(0.36, 0.62))
            after = reach if reach - after < 0.16 else after
            is_free = after >= reach
            break_row(kit, at + 0.004, after, row * ROW, depth=(kit.between(0.02, 0.14), kit.between(0.02, 0.14)) if is_free else (0, 0))
            at = after
        use_rock(kit, 0.9)
        size = kit.between(0.12, 0.22)
        with kit.upto(1):
            break_off(kit, (reach - kit.between(0.05, 0.3), row * ROW + ROW + size * 0.22, kit.between(-0.36, 0.36)), (size * 1.3, size * 0.7, size))
    return {"floor": True}


def make_crest(kit):
    """Обламаний верх 1,5 м уздовж X від y = 0: рештки двох рядів і щебінь на них."""
    at = -0.75
    while at < 0.74:
        after = min(0.75, at + kit.between(0.26, 0.5))
        after = 0.75 if 0.75 - after < 0.14 else after
        high = max(0.05, 0.2 + 0.24 * noise.noise((at * 1.7, 3.1, 0)) + kit.between(-0.05, 0.08))
        break_row(kit, at + 0.004, after, -0.04, high, depth=(kit.between(0, 0.12), kit.between(0, 0.12)))
        at = after
    for index in range(9):
        use_rock(kit, 0.88)
        size = kit.between(0.1, 0.26)
        with kit.upto(1 if index % 2 else 2):
            break_off(kit, (-0.65 + index * 0.16, 0.2 + size * 0.16, kit.between(-0.34, 0.34)), (size * 1.3, size * 0.75, size))
    return {"floor": False}


def make_broken_arch(kit):
    """Обламана арка прольотом 1 (як fortress-arch): ліва п'ята ціла, клинці над пустотою обриваються."""
    _, _, limit = find_arch()
    ends = [-limit, -limit * 0.68, -limit * 0.34, limit * 0.02]
    for index, thick in enumerate((0.31, 0.35, 0.27)):
        lay_voussoir(kit, ends[index] + 0.004, ends[index + 1] - 0.004, thick + kit.between(-0.012, 0.012), chips=1 if index < 2 else 4)
    lay_voussoir(kit, limit * 0.72, limit - 0.004, 0.25, chips=4)
    return {"floor": False}


def make_pile(kit):
    """Купа з підошвою: осип щебеню, на ньому тесані камені стіни під різними кутами."""
    for x, z, size in ((-0.42, 0.1, (1.35, 0.34, 1.05)), (0.42, -0.08, (1.25, 0.3, 1.1))):
        use_rock(kit, 0.8)
        break_off(kit, (x, 0.03, z), size)
    blocks = [(-0.3, 0.2, 0.05, 0.5), (0.24, 0.17, -0.2, 0.44), (0.05, 0.42, 0.12, 0.42), (0.62, 0.1, 0.22, 0.38), (-0.72, 0.08, -0.22, 0.4), (-0.12, 0.09, -0.52, 0.36), (0.36, 0.1, 0.48, 0.34), (-0.5, 0.09, 0.52, 0.32)]
    for x, y, z, long in blocks:
        use_stone(kit)
        with kit.at(x, y, z, kit.between(0, 3.1), kit.between(-0.42, 0.42), kit.between(-0.42, 0.42)):
            hew(kit, rect(-long / 2, -0.13, long / 2, 0.13), -0.15, 0.15, chamfer=0.022, pitch=0.014, chips=1)
    for index in range(14):
        turn, out = index * 2.4 + kit.between(-0.3, 0.3), 0.55 + 0.5 * math.sqrt((index + 1) / 14)
        size = kit.between(0.09, 0.24)
        use_rock(kit, 0.88)
        with kit.upto(1 if index < 7 else 0):
            break_off(kit, (math.sin(turn) * out * 1.02, size * 0.2, math.cos(turn) * out * 0.72), (size * 1.35, size * 0.75, size))
    return {"floor": True}


def turn_drum(kit, radius, low, high, slant=0.0, ragged=0.0):
    """Барабан колони з канелюрами; slant і ragged ламають верхній зріз."""
    use_stone(kit)
    shift, grain = kit.between(0, 40), (kit.between(0, 2), kit.between(0, 2))
    if not kit.is_kept:
        return
    sides, waist = kit.pick(36, 18, 9), kit.pick(4, 2, 1)
    mesh = bmesh.new()

    def find_spot(side, share):
        turn = side / sides * math.tau
        flute = 1 - 0.07 * abs(math.sin(turn * 6)) ** 0.7 if kit.level == 0 else 0.97
        reach = radius * flute * (1 - 0.05 * share) * (1 + 0.05 * noise.noise((math.sin(turn) * 2, share * 3 + shift, math.cos(turn) * 2)))
        x, z = math.sin(turn) * reach, math.cos(turn) * reach
        top = high + slant * x / radius + ragged * noise.noise((x * 5 + shift, 0, z * 5))
        return x, low + (top - low) * share, z

    rows = [[mesh.verts.new(find_spot(side, row / waist)) for side in range(sides)] for row in range(waist + 1)]
    uvs = {}
    for row in range(waist):
        for side in range(sides):
            after = (side + 1) % sides
            face = mesh.faces.new((rows[row][side], rows[row][after], rows[row + 1][after], rows[row + 1][side]))
            uvs[face] = [(across / sides * math.tau * radius + grain[0], share / waist * (high - low) + grain[1]) for across, share in ((side, row), (side + 1, row), (side + 1, row + 1), (side, row + 1))]
    peak = mesh.verts.new((radius * 0.1, high + ragged * 0.6 + slant * 0.1, 0))
    for side in range(sides):
        mesh.faces.new((rows[-1][side], rows[-1][(side + 1) % sides], peak))
    flat = map_box(0, grain)
    mesh.faces.new(rows[0][::-1])
    mesh.normal_update()
    kit.emit(mesh, set(), lambda face: uvs[face] if face in uvs else flat(face), Matrix.Identity(4), smooth=34)


def make_column(kit):
    """Уламок колони: база з обламаним стовбуром, поруч лежить барабан."""
    use_stone(kit)
    hew(kit, rect(-0.46, -0.08, 0.46, 0.16), -0.46, 0.46, chamfer=0.022, pitch=0.01, chips=3)
    use_stone(kit)
    kit.lathe([(0.0, 0.15), (0.43, 0.15), (0.45, 0.2), (0.43, 0.26), (0.37, 0.28), (0.36, 0.31), (0.39, 0.35), (0.36, 0.39), (0.0, 0.39)], 24, wobble=0.02)
    turn_drum(kit, 0.34, 0.38, 1.0)
    turn_drum(kit, 0.33, 1.004, 1.55, slant=0.26, ragged=0.16)
    with kit.at(0.98, 0.31, -0.22, 0.5, math.pi / 2, 0):
        turn_drum(kit, 0.33, -0.38, 0.3, slant=0.08, ragged=0.1)
    for x, z, size in ((0.5, 0.52, 0.26), (-0.52, 0.38, 0.18), (0.42, -0.6, 0.2), (1.5, 0.2, 0.22), (-0.44, -0.55, 0.14)):
        use_rock(kit, 0.88)
        with kit.upto(1):
            break_off(kit, (x, size * 0.2, z), (size * 1.3, size * 0.75, size))
    return {"floor": True}


def make_stalagmites(kit):
    """Гурт сталагмітів на спільній натічній підошві."""
    use_drip(kit, 0.9)
    drip(kit, (0, 0, 0), 0.16, 2.0, tip=0.85, skirt=0, sides=22)
    spots = [(0.1, 0.05, 1.7, 0.6), (-0.42, 0.2, 1.1, 0.5), (0.52, 0.3, 0.8, 0.46), (0.42, -0.34, 1.25, 0.44), (-0.3, -0.42, 0.55, 0.42), (-0.72, -0.12, 0.4, 0.38), (0.02, 0.62, 0.36, 0.4), (0.8, -0.05, 0.3, 0.34)]
    for x, z, high, wide in spots:
        use_drip(kit, 0.96)
        drip(kit, (x, 0.02, z), high, wide, tip=kit.between(0.25, 0.42), lean=(x * 0.1, z * 0.1), sides=14)
    return {"floor": True}


def make_flowstone(kit):
    """Натік на стіні z = 0: сповзає складчастими сходинками 1,9 м, спина на 5 см у стіні."""
    seed = kit.between(0, 40)

    def find_spot(across, along):
        x = (across - 0.5) * 1.9
        edge = 1 - abs(across * 2 - 1) ** 3.2
        fold = (along * 5 + 0.55 * noise.noise((x * 1.3, seed, 0))) % 1
        bulge = (0.14 + 0.42 * along ** 1.3) * edge
        rib = 0.06 * abs(math.sin(x * 9 + 2 * noise.noise((x, seed, along)))) * along
        step = 0.13 * math.sin(fold * math.pi) ** 0.6 * edge
        return Vector((x * (0.72 + 0.28 * along), 1.9 - along * 2.0, 0.05 - bulge - (step + rib) * edge))

    use_drip(kit)
    kit.sheet(26, 24, lambda across, along: find_spot(1 - across, along), uv=lambda across, along: (across * 1.9, along * 2.0))
    return {"floor": True}


def make_vault_edge(kit):
    """Краєчок склепіння: стіна z = 0, стеля y = 0; пласти нависають уступами над залою, з підошви ростуть сталактити."""
    with kit.at(y=-0.72):
        lay_strata(kit, 3.2, [(0.3, False, 0.0), (0.09, True, 0.12), (0.26, False, -0.16), (0.32, False, -0.34)], lambda y: -0.3 - 0.75 * y, lambda x: 0.12 * math.sin(x * 1.3))
    for x, z, high, wide in ((-1.0, -0.12, 0.42, 0.22), (-0.45, -0.3, 0.7, 0.28), (0.2, -0.18, 0.34, 0.2), (0.62, -0.3, 0.9, 0.3), (1.15, -0.1, 0.4, 0.22)):
        use_drip(kit)
        with kit.at(x=x, y=-0.6, z=z, roll=math.pi):
            drip(kit, (0, 0, 0), high, wide, tip=0.1, skirt=0.1, sides=11)
    return {"floor": False}


MODELS = {
    "ruin-edge-1": make_toothing,
    "ruin-edge-2": make_slope,
    "ruin-edge-3": make_crest,
    "ruin-arch": make_broken_arch,
    "ruin-pile": make_pile,
    "ruin-column": make_column,
    "ruin-stalagmites": make_stalagmites,
    "ruin-flowstone": make_flowstone,
    "ruin-vault-edge": make_vault_edge,
}
