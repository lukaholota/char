"""python mend_rims.py <public/world3d/figures/wear> <річ…> — суцільні латунні обідки на рівнях 1 і 2.

Спрощення рве тонкі валики; беремо їхню вісь із рівня 0 і будуємо заново з кількох граней. Крихти заклепок прибираємо.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_plate import find_pieces

DARK, BRASS, MAIL = 8, 9, 16
WIDTHS = {"rests": 3, "boneIds": 4, "boneShares": 4, "normals": 3, "uvs": 2, "kinds": 1, "shades": 2}
SHORTEST_RIM, CRUMB = 0.1, 0.03
# Темна підкладка коміра на спрощеній сітці зрізає кути й стирчить над обідком.
COLLAR_LOW, COLLAR_WIDE, SUNK = 1.53, 0.115, 0.008
# Біля самої шиї її видно за обідком: тонка жіноча шия цього краю не закриває.
THROAT_WIDE, THROAT_TOP = 0.1, 1.525
LAME_REACH, COVERED = 0.03, 0.9
# Заклепки на поясі паладина більші за решту й тримаються цілими ще на рівні 1.
BELT_RIVET, BELT_LOW, BELT_HIGH = 0.018, 1.038, 1.066
# Рівень: граней навколо валика, найбільший відхил осі в метрах, чи прибирати крихти всіх тканин.
DETAIL = {1: (4, 0.0008, False), 2: (3, 0.009, True)}
# Паладин на L2 інакше важчий за +3 %.
SUIT_DETAIL = {("paladin-cuirass", 2): (3, 0.014, True)}


def read_rows(pack):
    facts, read = pack
    rows = {name: read(name).reshape(-1, width) for name, width in WIDTHS.items()}
    return rows, rows["rests"] * facts["offsetStep"], read("index").reshape(-1, 3).astype(int)


def order_around(corners, links):
    """Місце кожної точки вздовж замкненого валика: фаза двох найповільніших хвиль на його сітці."""
    tied = np.zeros((corners, corners))
    for one, two in ((0, 1), (1, 2), (2, 0)):
        tied[links[:, one], links[:, two]] = tied[links[:, two], links[:, one]] = 1
    waves = np.linalg.eigh(np.diag(tied.sum(1)) - tied)[1]
    return np.arctan2(waves[:, 1], waves[:, 2])


def find_axis(spots, links):
    """Вісь валика, рівномірно по довжині, та його радіус."""
    turn = order_around(len(spots), links)
    steps = len(spots) // 6
    stations = np.linspace(-np.pi, np.pi, steps, endpoint=False)
    near = np.exp(-(((turn[None] - stations[:, None] + np.pi) % (2 * np.pi) - np.pi) / (2 * np.pi / steps)) ** 2)
    axis = near @ spots / near.sum(1, keepdims=True)
    away = np.linalg.norm(spots[:, None] - axis[None], axis=2).min(1)
    return axis, float(np.median(away))


def thin_axis(axis, error):
    """Найменше точок, з якими ламана не відходить від осі далі за error."""
    kept = {0, len(axis) // 2}
    while True:
        marks, added = sorted(kept), False
        for start, end in zip(marks, [*marks[1:], marks[0] + len(axis)]):
            among = np.arange(start + 1, end)
            if not len(among):
                continue
            one, two = axis[start], axis[end % len(axis)]
            along = two - one
            share = np.clip((axis[among % len(axis)] - one) @ along / (along @ along), 0, 1)
            off = np.linalg.norm(axis[among % len(axis)] - one - share[:, None] * along, axis=1)
            if off.max() > error:
                kept.add(int(among[off.argmax()] % len(axis)))
                added = True
        if not added:
            return axis[marks]


def build_rim(rows, spots, axis, radius, sides):
    """Валик навколо осі; кістки, тінь і місце на тканині — від найближчих вершин рівня 0."""
    ahead = np.roll(axis, -1, 0) - axis
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    along = ahead + np.roll(ahead, 1, 0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    outward = axis - axis.mean(0)
    outward -= (outward * along).sum(1, keepdims=True) * along
    outward /= np.linalg.norm(outward, axis=1, keepdims=True)
    across = np.cross(along, outward)
    angles = np.arange(sides) * 2 * np.pi / sides
    normals = np.cos(angles)[None, :, None] * outward[:, None] + np.sin(angles)[None, :, None] * across[:, None]
    # Гранований валик тонший за круглий: вирівнюємо площу перерізу.
    wide = radius * np.sqrt(2 * np.pi / (sides * np.sin(2 * np.pi / sides)))
    placed = (axis[:, None] + normals * wide).reshape(-1, 3)
    nearest = np.linalg.norm(placed[:, None] - spots[None], axis=2).argmin(1)
    rim = {name: rows[name][nearest].copy() for name in WIDTHS}
    rim["normals"] = np.round(normals.reshape(-1, 3) * 127).astype(np.int8)
    for name in ("boneIds", "boneShares", "uvs"):
        rim[name] = np.repeat(rim[name][::sides], sides, 0)
    rim["shades"] = np.repeat(rim["shades"].reshape(-1, sides, 2).max(1), sides, 0)
    ring, side = np.meshgrid(np.arange(len(axis)), np.arange(sides), indexing="ij")
    corner = lambda one, two: ((one % len(axis)) * sides + two % sides).reshape(-1)
    here, up = (corner(ring, side), corner(ring, side + 1)), (corner(ring + 1, side), corner(ring + 1, side + 1))
    faces = np.concatenate([np.stack([here[0], here[1], up[0]], 1), np.stack([here[1], up[1], up[0]], 1)])
    first = placed[faces[0]]
    if np.cross(first[1] - first[0], first[2] - first[0]) @ normals.reshape(-1, 3)[faces[0]].sum(0) < 0:
        faces = faces[:, ::-1]
    return rim, placed, faces


def find_rims(rows, spots, faces):
    brass = faces[(rows["kinds"][faces, 0] == BRASS).all(1)]
    piece = find_pieces(spots, brass)[brass[:, 0]]
    for one in np.unique(piece):
        rim = brass[piece == one]
        if np.ptp(spots[rim.reshape(-1)], 0).max() < SHORTEST_RIM:
            continue
        _, first, links = np.unique(np.round(spots[rim.reshape(-1)] * 2e4).astype(int), axis=0, return_index=True, return_inverse=True)
        corners, links = spots[rim.reshape(-1)[first]], links.reshape(-1, 3)
        # Замкнений валик без країв: граней рівно вдвічі більше, ніж точок.
        if len(links) == 2 * len(corners):
            yield np.unique(rim), corners, links


def is_covered(axis, spots, faces):
    """Чи весь валик лежить під іншою пластиною: спрощена пластина осідає, і він проступив би крізь неї."""
    corner = spots[faces[:, 0]]
    one, two = spots[faces[:, 1]] - corner, spots[faces[:, 2]] - corner
    met = []
    for spot in axis[:: max(1, len(axis) // 24)]:
        outward = spot * [1, 0, 1] / np.hypot(spot[0], spot[2])
        for lift in (-0.3, 0.2, 0.7, 1.5):
            ray = outward + [0, lift, 0]
            across, away = np.cross(ray, two), spot - corner
            size = (one * across).sum(1)
            size[np.abs(size) < 1e-12] = np.inf
            beside = np.cross(away, one)
            u, v, reach = (away * across).sum(1) / size, beside @ ray / size, (two * beside).sum(1) / size
            met.append(((u >= 0) & (v >= 0) & (u + v <= 1) & (reach > 0.001) & (reach < LAME_REACH)).any())
    return np.mean(met) > COVERED


def drop_worn(rows, spots, faces, axes):
    """Прибирає старі клапті валиків і крихти заклепок."""
    brass = (rows["kinds"][faces, 0] == BRASS).all(1)
    piece = np.full(len(faces), -1)
    piece[brass] = find_pieces(spots, faces[brass])[faces[brass][:, 0]]
    ends = np.concatenate([np.roll(axis, -1, 0) for axis in axes])
    starts = np.concatenate(axes)
    worn = np.zeros(len(faces), bool)
    for one in np.unique(piece[brass]):
        among = piece == one
        points = np.concatenate([spots[faces[among]].reshape(-1, 3), spots[faces[among]].mean(1)])
        share = np.clip(((points[:, None] - starts) * (ends - starts)).sum(2) / ((ends - starts) ** 2).sum(1), 0, 1)
        off = np.linalg.norm(points[:, None] - starts - share[:, :, None] * (ends - starts), axis=2).min(1)
        is_rivet = np.ptp(points, 0).max() > BELT_RIVET and points[:, 1].min() > BELT_LOW and points[:, 1].max() < BELT_HIGH
        worn[among] = (np.ptp(points, 0).max() < CRUMB and not is_rivet) or np.median(off) < 0.006
    return faces[~worn]


def drop_crumbs(spots, faces):
    piece = find_pieces(spots, faces)[faces[:, 0]]
    small = [one for one in np.unique(piece) if np.ptp(spots[faces[piece == one]].reshape(-1, 3), 0).max() < CRUMB]
    return faces[~np.isin(piece, small)]


def sink_lining(rows, spots, step):
    collar = (rows["kinds"][:, 0] == DARK) & (np.hypot(spots[:, 0], spots[:, 2]) < COLLAR_WIDE) & (spots[:, 1] > COLLAR_LOW)
    sunk = spots - collar[:, None] * [0, SUNK, 0]
    throat = np.isin(rows["kinds"][:, 0], (DARK, MAIL)) & (np.hypot(spots[:, 0], spots[:, 2]) < THROAT_WIDE) & (sunk[:, 1] < COLLAR_LOW + 0.03)
    sunk[throat, 1] = np.minimum(sunk[throat, 1], THROAT_TOP)
    rows["rests"] = quantize(sunk, step)


def mend(pack, fine, sides, error, is_far):
    facts, read = pack
    rows, spots, faces = read_rows(pack)
    fine_rows, fine_spots, fine_faces = read_rows(fine)
    rims = [(held, *find_axis(corners, links)) for held, corners, links in find_rims(fine_rows, fine_spots, fine_faces)]
    plates = fine_faces[(fine_rows["kinds"][fine_faces, 0] != BRASS).all(1)]
    covered = [is_covered(axis, fine_spots, plates) for _, axis, _ in rims]
    kept = drop_worn(rows, spots, faces, [axis for _, axis, _ in rims])
    if is_far:
        kept = drop_crumbs(spots, kept)
    sink_lining(rows, spots, facts["offsetStep"])
    used, kept_index = np.unique(kept, return_inverse=True)
    parts, indexes, offset = [{name: rows[name][used] for name in WIDTHS}], [kept_index.reshape(-1, 3)], len(used)
    for held, axis, radius in (rim for rim, under in zip(rims, covered) if not under):
        rim, placed, links = build_rim({name: fine_rows[name][held] for name in WIDTHS}, fine_spots[held], thin_axis(axis, error), radius, sides)
        rim["rests"] = quantize(placed, facts["offsetStep"])
        parts, indexes, offset = [*parts, rim], [*indexes, links + offset], offset + len(placed)
        print(f"  валик {np.ptp(axis, 0).round(2)}: радіус {radius * 1000:.1f} мм, {len(links)} граней")
    joined = {name: np.concatenate([part[name] for part in parts]) for name in WIDTHS}
    arrays = {name: Steps(values, WIDTHS[name]) if name in ("rests", "uvs") else values.reshape(-1) for name, values in joined.items()}
    index = np.concatenate(indexes)
    print(f"  граней {len(faces)} → {len(index)}, вершин {len(spots)} → {offset}")
    arrays = {**arrays, "index": index.reshape(-1).astype(read("index").dtype), "hides": Steps(read("hides"))}
    return {name: value for name, value in facts.items() if name != "arrays"}, {name: arrays[name] if name in arrays else read(name) for name in facts["arrays"]}


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    for suit in sys.argv[2:]:
        fine = read_pack(wear / f"{suit}-0.bin")
        for level, detail in DETAIL.items():
            path = wear / f"{suit}-{level}.bin"
            print(suit, level)
            print(" ", write_pack(path, *mend(read_pack(path), fine, *SUIT_DETAIL.get((suit, level), detail)))["bytes"], "байтів")
