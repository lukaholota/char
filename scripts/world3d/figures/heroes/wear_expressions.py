"""Міміка людської голови на голові іншої форми: шкіра повторює сам рух, а не зсув кожної точки, а повіки змикаються навколо нового ока."""
import numpy as np
import trimesh
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

from sculpt import ease

# частки метра: наскільки далеко шкіра тягне за собою сусідню, наскільки розгладжуються людські складки щік, товщина повіки; далі — межі складок
PULL = 0.018
FOLD = 0.0055
LID = 0.0009
WAVE = 0.011
LIFT = 0.0095
CHEEK = 0.016
TOUCH = 0.006
FOLLOW = (0.15, 0.55)
OPEN = 0.09
CREASE = 0.004
SQUEEZE = 0.6
ROUNDS = 6
PART_ROUNDS = 20
OVERLAP = 0.008
DEEPEST = 0.0004
TAUT = 0.0035
FLAT = 0.0007


def find_slopes(v, faces):
    """Нахили лінійних функцій на кожному трикутнику та його площа."""
    a, b, c = v[faces[:, 0]], v[faces[:, 1]], v[faces[:, 2]]
    normal = np.cross(b - a, c - a); twice = np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12); normal = normal / twice
    return np.stack([np.cross(normal, edge) / np.maximum(twice, 1e-8) for edge in (c - b, a - c, b - a)], 1), twice[:, 0] / 2, normal


def build_sums(v, faces):
    slopes, area, _ = find_slopes(v, faces); count = len(v)
    pairs = np.einsum("fid,fjd->fij", slopes, slopes) * area[:, None, None]
    stiff = coo_matrix((pairs.ravel(), (np.repeat(faces, 3, 1).ravel(), np.tile(faces, (1, 3)).ravel())), (count, count)).tocsc()
    mass = np.bincount(faces.ravel(), np.repeat(area / 3, 3), count) + 1e-12
    return stiff, mass


def soften_folds(moves, plain, v, faces):
    """Людські складки щік лягли б поруч зі складками нової голови ямами; губи, повіки й перенісся лишаються чіткими. plain каже, де що на обличчі."""
    stiff, mass = build_sums(v, faces); soft = splu((diags(mass) + stiff * FOLD ** 2).tocsc())
    x, y, z = np.abs(plain[:, 0]), plain[:, 1], plain[:, 2]
    lips = ease(0.032, 0.018, x) * ease(0.660, 0.676, y) * ease(0.716, 0.706, y) * ease(0.09, 0.11, z)
    lids = ease(0.030, 0.020, np.linalg.norm(np.stack([x - 0.0321, y - 0.7668, z - 0.1243], 1), axis=1))
    knit = ease(0.034, 0.022, x) * ease(0.758, 0.772, y) * ease(0.822, 0.806, y) * ease(0.09, 0.11, z)
    sharp = np.maximum(np.maximum(lips, lids), knit)[:, None]
    return {name: move * sharp + soft.solve(move * mass[:, None]) * (1 - sharp) for name, move in moves.items()}


def fill_pockets(spots, v, spread, faces):
    """Наскільки назовні треба вивести шкіру там, де рух зробив западину, якої в спокої не було."""
    def find_dents(at): tight = spread(at); out = trimesh.Trimesh(tight, faces, process=False).vertex_normals; return np.einsum("vd,vd->v", tight - at, out), out
    (now, out), (rest, _) = find_dents(spots), find_dents(v)
    return out * np.maximum(now - np.maximum(rest, 0), 0)[:, None]


def widen_moves(moves, plain, v, faces):
    """Брови й щоки підіймаються широкою хвилею, а шкіра поруч натягується: важка голова виду інакше складається в ріжки, ями й кишені."""
    stiff, mass = build_sums(v, faces); spreads = {wide: (lambda solve: lambda spots: solve(spots * mass[:, None]))(splu((diags(mass) + stiff * wide ** 2).tocsc()).solve) for wide in (WAVE, CHEEK)}; widened = dict(moves)
    x, y, z = np.abs(plain[:, 0]), plain[:, 1], plain[:, 2]; column = lambda share: share[:, None]
    high, brow = [column(ease(low, low + 0.016, y) * ease(0.02, 0.06, z)) for low in (0.776, 0.758)]
    under = column(ease(0.774, 0.781, y) * ease(0.806, 0.794, y) * ease(0.010, 0.018, x) * ease(0.056, 0.046, x) * ease(0.07, 0.09, z))
    cheek = column(ease(0.018, 0.028, x) * ease(0.684, 0.698, y) * ease(0.757, 0.745, y) * ease(0.02, 0.05, z))
    for name in ("raise", "pain"):
        wave = moves[name] * (1 - high) + spreads[WAVE](moves[name]) * high; far = np.linalg.norm(wave, axis=1, keepdims=True)
        wave = wave * (1 - brow + brow * LIFT / np.maximum((far ** 4 + LIFT ** 4) ** .25, LIFT))
        widened[name] = wave + fill_pockets(v + wave, v, spreads[WAVE], faces) * under * np.clip(np.maximum(wave[:, 1:2], 0) / LIFT * 2, 0, 1)
    for name in ("smile", "pain"):
        wave = widened[name] * (1 - cheek) + spreads[CHEEK](widened[name]) * cheek
        widened[name] = wave + fill_pockets(v + wave, v, spreads[CHEEK], faces) * cheek
    return widened


def turn_moves(moves, plain, v, faces):
    """Кожен трикутник нової голови повертається й тягнеться так, як людський під ним."""
    was, _, was_normal = find_slopes(plain, faces); now, area, _ = find_slopes(v, faces)
    stiff, mass = build_sums(v, faces); solved = splu((stiff + diags(mass / PULL ** 2)).tocsc()); turned = {}
    for name, move in moves.items():
        moved = plain + move; a, b, c = (moved[faces[:, at]] for at in range(3)); normal = np.cross(b - a, c - a); normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
        bend = np.einsum("fid,fie->fde", was, move[faces]) + np.einsum("fd,fe->fde", was_normal, normal - was_normal)
        rest = np.einsum("fid,fie->fde", now, v[faces]); goal = np.einsum("fdk,fke->fde", rest, bend)
        push = np.einsum("fid,fde->fie", now, goal) * area[:, None, None]
        sums = np.stack([np.bincount(faces.ravel(), push[:, :, axis].ravel(), len(v)) for axis in range(3)], 1)
        turned[name] = solved.solve(sums + move * (mass / PULL ** 2)[:, None])
        turned[name] *= np.minimum(1, np.linalg.norm(move, axis=1) / 2e-4)[:, None]
    return turned


def find_rims(rest):
    """Краї повік людини: по стовпчиках найбільший просвіт між точками біля ока. rest — точки в радіусах ока."""
    near = np.flatnonzero((np.linalg.norm(rest, axis=1) < 1.13) & (np.linalg.norm(rest, axis=1) > 0.99) & (rest[:, 2] > 0.2)); columns = []
    for middle in np.arange(-0.9, 0.9, 0.04):
        here = near[np.abs(rest[near, 0] - middle) < 0.035]; here = here[np.argsort(rest[here, 1])]
        if len(here) < 6: continue
        wide = np.diff(rest[here, 1]); at = int(wide.argmax())
        if wide[at] > OPEN: columns.append((here[at + 1:][rest[here[at + 1:], 1] < rest[here[at + 1], 1] + 0.05], here[:at + 1][rest[here[:at + 1], 1] > rest[here[at], 1] - 0.05]))
    return columns


def meet_lids(spots, follows, rims, touch=TOUCH, most=np.inf):
    """Кожен стовпчик верхньої повіки зупиняється рівно там, де торкнеться нижньої: ні щілини, ні перетискання."""
    turn = np.arctan2(spots[:, 1], spots[:, 2]); rims = [(upper, lower) for upper, lower in rims if follows[upper].min() > 0.4 and follows[lower].max() < 0.6]
    at, need = np.array([(spots[upper, 0].mean(), turn[lower].max() - turn[upper].min() - touch) for upper, lower in rims]).T; need = np.minimum(need, most)
    weight = np.exp(-((spots[:, :1] - at) / 0.05) ** 2 / 2); reach = weight.max(1); by = (weight @ need) / np.maximum(weight.sum(1), 1e-9) * reach ** 2 * follows[:, 0]
    y, z = spots[:, 1].copy(), spots[:, 2].copy(); spots[:, 1], spots[:, 2] = y * np.cos(by) + z * np.sin(by), z * np.cos(by) - y * np.sin(by)
    return spots


def close_lids(blink, plain, v, eyes, human):
    """Верхня повіка лягає на нове око так, як людська на своє, і сходиться з нижньою там, де та стоїть на новій голові."""
    shut = blink + 0.0; length = np.linalg.norm(blink, axis=1)
    for eye, was in zip(eyes, human):
        near = np.flatnonzero(np.linalg.norm(plain - was[:3], axis=1) < was[3] * 1.9)
        rest, goal, new = (plain[near] - was[:3]) / was[3], (plain[near] + blink[near] - was[:3]) / was[3], (v[near] - eye[:3]) / eye[3]
        follows = ease(*FOLLOW, length[near] / length[near].max())[:, None]
        still = np.flatnonzero((follows[:, 0] < 0.05) & (np.linalg.norm(rest, axis=1) < 1.16) & (rest[:, 2] > 0) & (rest[:, 1] < 0.1))
        far, who = cKDTree(goal[still]).query(goal, 24); weight = np.exp(-(far / 0.12) ** 2 / 2) + 1e-9
        shift = np.einsum("nk,nkd->nd", weight, (new - rest)[still][who]) / weight.sum(1, keepdims=True)
        spots = (new + goal - rest) * (1 - follows) + (goal + shift) * follows
        spots = meet_lids(spots, follows, find_rims(rest))
        thick = [(np.linalg.norm(at, axis=1, keepdims=True) - 1) * ball[3] for at, ball in ((rest, was), (goal, was), (new, eye))]
        high = (thick[2] + thick[1] - thick[0]) * (1 - follows) + thick[1] * follows
        high = np.maximum(high, np.minimum(thick[1], LID))
        fade = ease(1.9, 1.5, np.linalg.norm(rest, axis=1))[:, None]
        placed = eye[:3] + spots / np.linalg.norm(spots, axis=1, keepdims=True) * (eye[3] + high)
        shut[near] = blink[near] * (1 - fade) + (placed - v[near]) * fade
    return shut


def find_pierced(at, edges, faces):
    """Кінці ребер, що опинилися під чужим трикутником: точка, трикутник, глибина."""
    mesh = trimesh.Trimesh(at, faces, process=False); start, way = at[edges[:, 0]], at[edges[:, 1]] - at[edges[:, 0]]; long = np.linalg.norm(way, axis=1); found = []
    for flip in (False, True):
        spot, step = (at[edges[:, 1]], -way) if flip else (start, way)
        tri, ray, hit = mesh.ray.intersects_id(spot + step * 0.02, step / long[:, None], multiple_hits=False, return_locations=True)
        kept = (np.linalg.norm(hit - spot[ray], axis=1) < long[ray] * 0.96) & ~(faces[tri][:, :, None] == edges[ray][:, None, :]).any((1, 2)); tri, ray, hit = tri[kept], ray[kept], hit[kept]
        under = np.einsum("nki,ni->nk", at[edges[ray]] - hit[:, None], mesh.face_normals[tri]); side = under.argmin(1)
        found.append((edges[ray, side], tri, -under[np.arange(len(ray)), side]))
    return [np.concatenate(part) for part in zip(*found)], mesh.face_normals


def part_lids(shut, v, eyes, faces):
    """Там, де в кутиках ока шари повік пройшли одне крізь одного, вони розсуваються порівну, а вивернуті грані розправляються за сусідніми."""
    close = np.min([np.linalg.norm(v - eye[:3], axis=1) / eye[3] for eye in eyes], axis=0) < 1.7
    faces = faces[close[faces].all(1)]; used, faces = np.unique(faces, return_inverse=True); faces = faces.reshape(-1, 3); rest, at = v[used], (v + shut)[used]
    edges = np.unique(np.sort(np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0); count = len(used); _, _, flat = find_slopes(rest, faces)
    link = coo_matrix((np.ones(len(edges) * 2), (np.concatenate([edges[:, 0], edges[:, 1]]), np.concatenate([edges[:, 1], edges[:, 0]]))), (count, count)).tocsr(); link = diags(1 / np.maximum(np.asarray(link.sum(1))[:, 0], 1)) @ link
    border = np.zeros(count, bool); border[np.max([np.linalg.norm(rest - eye[:3], axis=1) / eye[3] < 1.6 for eye in eyes], axis=0)] = True
    ball = [(eye[:3], np.minimum(np.linalg.norm(rest - eye[:3], axis=1), eye[3] + LID / 2), np.linalg.norm(rest - eye[:3], axis=1) < eye[3] * 1.7) for eye in eyes]
    for _ in range(PART_ROUNDS):
        (spot, tri, depth), normals = find_pierced(at, edges, faces); _, _, now = find_slopes(at, faces); bent = np.unique(faces[np.einsum("fd,fd->f", flat, now) < 0])
        if not len(spot) and not len(bent): break
        push = normals[tri] * np.minimum(depth, DEEPEST)[:, None] / 2; where = np.concatenate([spot, faces[tri].ravel()]); ways = np.concatenate([push, -np.repeat(push, 3, 0)])
        total = np.maximum(np.bincount(where, minlength=count), 1); move = np.stack([np.bincount(where, ways[:, axis], count) for axis in range(3)], 1) / total[:, None]
        shift = at - rest; calm = np.zeros(count); calm[bent] = 0.5; move += (link @ shift - shift) * calm[:, None]
        at += np.where(border[:, None], (move + link @ move) * 0.7, 0)
        for center, least, mine in ball:
            way = at - center; far = np.maximum(np.linalg.norm(way, axis=1), 1e-9); at = np.where(mine[:, None], center + way * (np.maximum(far, least) / far)[:, None], at)
    shut = shut + 0.0; shut[used] = at - rest
    return shut


def seal_lids(shut, blink, plain, v, eyes, human, touch=OVERLAP):
    """Після розсування між краями лишається волосяна щілина: верхня повіка дотягується до нижньої ще раз."""
    shut = shut + 0.0; length = np.linalg.norm(blink, axis=1)
    for eye, was in zip(eyes, human):
        near = np.flatnonzero(np.linalg.norm(plain - was[:3], axis=1) < was[3] * 1.9); rest = (plain[near] - was[:3]) / was[3]
        spots = meet_lids((v[near] + shut[near] - eye[:3]) / eye[3], ease(*FOLLOW, length[near] / length[near].max())[:, None], find_rims(rest), touch, 0)
        shut[near] += (eye[:3] + spots * eye[3] - v[near] - shut[near]) * ease(1.9, 1.5, np.linalg.norm(rest, axis=1))[:, None]
    return shut


def smooth_lids(shut, blink, plain, v, eyes, human, faces):
    """Закрита повіка — одна гладка опуклість по кулі ока: горби від складки, розсування й чужої товщини розходяться, середина прилягає щільніше, а край, кутики й складка лишаються."""
    shut = shut + 0.0; length = np.linalg.norm(blink, axis=1); at = v + shut; stiff, mass = build_sums(at, faces); out = trimesh.Trimesh(at, faces, process=False).vertex_normals
    for eye, was in zip(eyes, human):
        way = at - eye[:3]; far = np.linalg.norm(way, axis=1); way /= np.maximum(far, 1e-9)[:, None]; near = np.linalg.norm(plain - was[:3], axis=1) < was[3] * 1.9
        front = near & (np.einsum("vd,vd->v", out, way) > 0.5) & (far < eye[3] * 1.3); known = mass * np.where(front, 1, 1e-3)
        even = splu((diags(known) + stiff * TAUT ** 2).tocsc()).solve(known * np.where(near, far, eye[3]))
        even = even - FLAT * ease(0.75, 0.25, np.abs(way[:, 0])) * ease(-0.42, -0.15, way[:, 1]) * ease(0.8, 0.5, way[:, 1])
        share = front * ease(0.45, 0.75, length / length[near].max()) * ease(0.9, 0.7, np.abs(way[:, 0]))
        shut += way * ((np.maximum(even, eye[3] + LID / 2) - far) * share)[:, None]
    return shut


def ease_creases(moves, v, faces):
    """Де шкіра стискається більш як на дві пʼятих чи вивертається, рух переймає сусідній — складка лягає мʼяко, без ями."""
    stiff, mass = build_sums(v, faces); soft = splu((diags(mass) + stiff * CREASE ** 2).tocsc()); _, wide, rest = find_slopes(v, faces); eased = {}
    for name, move in moves.items():
        for _ in range(ROUNDS):
            _, area, normal = find_slopes(v + move, faces); tight = (area < SQUEEZE * wide) | (np.einsum("fd,fd->f", rest, normal) < 0.2); tight &= np.abs(move[faces]).max((1, 2)) > 2e-4
            if not tight.any(): break
            spots = np.zeros(len(v)); spots[faces[tight].ravel()] = 1; share = np.clip(soft.solve(spots * mass) * 4, 0, 1)[:, None]
            move = move * (1 - share) + soft.solve(move * mass[:, None]) * share
        eased[name] = move
    return eased


def wear_expressions(moves, plain, v, eyes, human, faces):
    """faces — трикутники; eyes і human — центр і радіус обох очей нової та людської голови."""
    turned = turn_moves(soften_folds(moves, plain, plain, faces), plain, v, faces)
    turned = ease_creases(widen_moves(soften_folds(turned, plain, v, faces), plain, v, faces), v, faces)
    def settle_lids(shut):
        return seal_lids(part_lids(shut, v, eyes, faces), moves["blink"], plain, v, eyes, human)

    shut = settle_lids(close_lids(moves["blink"], plain, v, eyes, human))
    return {**turned, "blink": settle_lids(smooth_lids(shut, moves["blink"], plain, v, eyes, human, faces))}
