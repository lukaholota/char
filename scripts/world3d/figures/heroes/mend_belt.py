"""python mend_belt.py <public/world3d/figures/wear> <річ…> — пояс поверх лат сідає на них без просвіту.

Обруч стояв над талією. Тепер він натягнутий на те, що під ним: від пластини поділу через її валик до панцира.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_plate import find_pieces
from mend_rims import WIDTHS, read_rows

SATIN, LINEN, LEATHER, BRASS, THREAD = 2, 3, 7, 9, 13
DEEP = 0.032
WAYS = np.radians(np.arange(360) - 180)
# Краї шкіри, на якій висоті пояс торкається лат згори й знизу, з чого він зшитий. На паладині під поясом лишився ремінь лицаря.
SUITS = {
    "paladin-cuirass": {"low": 1.026, "high": 1.078, "kinds": (LINEN, LEATHER, BRASS), "hidden": (1.005, 1.070)},
    "knight-cuirass": {"low": 1.0186, "high": 1.0546, "kinds": (SATIN, LEATHER, BRASS), "corner": 0.86},
}
LIFT, STEEPEST, SOFTNESS = 0.002, 0.25, 4
SHARES = np.linspace(0, 1, 27)
ROUNDS, CLEAR = 12, 0.001
# Частка висоти шкіри, на якій її закруглений край ще не рахуємо.
EDGE = 0.1
# Облямівка лежить на самому закругленні: піднята нарівні з пряжкою, вона відійшла б від лат.
TRIM_LIFT = 0.002
# Пояс рухається з тим, на чому лежить: ваги беремо з лат і полотнини поруч, розмиті на цю відстань.
HOLD_NEAR, STEEL = 0.012, 10
# Полотнина на спині висить за талією на 4 см: пояс її притягує, вище й нижче вона поволі відходить до свого місця.
HEM, RIM, TOP, BLADES = 0.84, 1.055, 1.078, 1.44
CLOTH, CLOTH_SOFTNESS, ARM = 0.004, 8, 0.215
SKIRT_HEIGHTS, CAPE_HEIGHTS = np.arange(1.0, RIM, 0.01), np.arange(TOP, BLADES - 0.03, 0.02)


def turn_by(spots):
    return np.arctan2(spots[:, 0], spots[:, 2] - DEEP), np.hypot(spots[:, 0], spots[:, 2] - DEEP)


def read_around(values, way):
    return np.interp((way + np.pi) % (2 * np.pi), WAYS + np.pi, values, period=2 * np.pi)


def fill_around(values, known):
    return np.interp(WAYS, WAYS[known], values[known], period=2 * np.pi)


def measure_apart():
    return np.abs((np.arange(360)[:, None] - np.arange(360) + 180) % 360 - 180)


def soften_around(values, softness):
    near = np.exp(-((measure_apart() / softness) ** 2) / 2)
    return near @ values / near.sum(1)


def measure_ring(spots):
    way, away = turn_by(spots)
    near = np.abs((way[:, None] - WAYS + np.pi) % (2 * np.pi) - np.pi) < 0.06
    return fill_around(np.array([np.median(away[one]) if one.any() else 0 for one in near.T]), near.any(0))


def find_belt(rows, spots, faces, suit):
    """Грані шкіри пояса, усього пояса з пряжкою й заклепками та схованого під ним."""
    piece, kinds = find_pieces(spots, faces)[faces[:, 0]], rows["kinds"][faces[:, 0], 0]
    held = {one: spots[np.unique(faces[piece == one])] for one in np.unique(piece[np.isin(kinds, suit["kinds"])])}
    is_among = lambda one, low, high: held[one][:, 1].min() > low and held[one][:, 1].max() < high
    leather = (kinds == LEATHER) & np.isin(piece, [one for one in held if np.ptp(held[one][:, 0]) > 0.35 and is_among(one, suit["low"] - 0.002, suit["high"] + 0.002)])
    ring = measure_ring(spots[np.unique(faces[leather])])

    def is_worn_over(one):
        way, away = turn_by(held[one])
        return is_among(one, suit["low"] - 0.012, suit["high"] + 0.012) and -0.003 < np.median(away - read_around(ring, way)) < 0.02

    belt = leather | np.isin(piece, [one for one in held if is_worn_over(one)])
    hidden = ~belt & np.isin(piece, [one for one in held if "hidden" in suit and is_among(one, *suit["hidden"])])
    if "hidden" in suit:
        height = spots[faces][..., 1]
        hidden |= (kinds == THREAD) & (height.min(1) > suit["hidden"][0]) & (height.max(1) < suit["hidden"][1])
    return leather, belt, hidden, ring


def find_back_cloth(rows, spots, faces):
    """Полотнина над поясом і під ним."""
    piece, kinds = find_pieces(spots, faces)[faces[:, 0]], rows["kinds"][faces[:, 0], 0]
    cloth = np.isin(kinds, (SATIN, LINEN))
    held = {one: spots[faces[piece == one]] for one in np.unique(piece[cloth]) if cloth[piece == one].all()}
    behind = {one: corners[..., 1].max() > RIM for one, corners in held.items() if corners[..., 2].max() < -0.05}
    return [cloth & np.isin(piece, [one for one, is_above in behind.items() if is_above == above]) for above in (True, False)]


def cast_out(spots, faces, height):
    """Найдальша від осі точка поверхні на цій висоті в кожному напрямку."""
    corners = spots[faces] - [0, height, 0]
    corners = corners[(corners[:, :, 1].min(1) < 0) & (corners[:, :, 1].max(1) > 0)]
    far = np.zeros(len(WAYS))
    for corner in corners:
        ends = [one + (two - one) * one[1] / (one[1] - two[1]) for one, two in zip(corner, np.roll(corner, -1, 0)) if (one[1] > 0) != (two[1] > 0)]
        way, away = turn_by(np.linspace(ends[0], ends[1], 2 + int(np.linalg.norm(ends[1] - ends[0]) / 0.002)))
        np.maximum.at(far, (np.round(np.degrees(way)).astype(int) + 180) % 360, away)
    return far


def settle_reach(far):
    far = (far - np.radians(measure_apart()) * STEEPEST).max(1)
    return soften_around(np.where(measure_apart() <= SOFTNESS, far, 0).max(1), SOFTNESS) + LIFT


def measure_slack(spots, cloth, under, height):
    """Наскільки полотнину можна підтягти на цій висоті, щоб вона не торкнулася того, що під нею."""
    over = cast_out(spots, cloth, height)
    if not over.any():
        return np.zeros(360)
    slack = (fill_around(over, over > 0) - CLOTH - settle_reach(cast_out(spots, under, height))).clip(0)
    return soften_around(np.where(measure_apart() < CLOTH_SOFTNESS, slack, np.inf).min(1), CLOTH_SOFTNESS)


def find_slack(parts):
    """Наскільки підтягти край біля пояса: полотнині над ним і під ним."""
    spots, faces, cloth = parts["spots"], parts["faces"], parts["cape"] | parts["skirt"]
    under = faces[~cloth & ~parts["belt"] & ~parts["hidden"] & (np.abs(spots[faces][..., 0]).max(1) < ARM)]
    cape = np.array([measure_slack(spots, faces[cloth], under, height) for height in CAPE_HEIGHTS]) / fade_cape(CAPE_HEIGHTS)[:, None]
    skirt = np.array([measure_slack(spots, faces[cloth], under, height) for height in SKIRT_HEIGHTS])
    return {"cape": cape.min(0), "skirt": skirt.min(0)}


def fade_cape(height):
    return np.interp(height, [TOP, BLADES], [1, 0])


def fade_skirt(height):
    return np.interp(height, [HEM, SKIRT_HEIGHTS[0]], [0, 1])


def pull_cloth(slack, fade):
    def move(spots):
        way, away = turn_by(spots)
        keep = 1 - fade(spots[:, 1]) * read_around(slack, way) / away
        return np.stack([spots[:, 0] * keep, spots[:, 1], (spots[:, 2] - DEEP) * keep + DEEP], 1)

    return move


def find_reach(parts, suit):
    under = parts["faces"][~parts["belt"] & ~parts["hidden"]]
    return np.array([settle_reach(cast_out(parts["spots"], under, height)) for height in suit["low"] + SHARES * (suit["high"] - suit["low"])])


def tighten_over(reach):
    """Натягнута шкіра: опукла оболонка того, що під нею, знизу вгору."""
    taut = reach.copy()
    for one in range(len(SHARES)):
        for two in range(one + 2, len(SHARES)):
            share = np.linspace(0, 1, two - one + 1)[1:-1, None]
            taut[one + 1 : two] = np.maximum(taut[one + 1 : two], reach[one] * (1 - share) + reach[two] * share)
    return taut


def spread_over(taut, heights, fold):
    """Поперек пояса шкіра лягає рівними кроками вздовж вигину; на лицарі ряд fold припадає на сам злам."""
    rise, chord = (heights - heights[0])[:, None], taut[-1] - taut[0]
    off = (taut - taut[0]) * rise[-1] - rise * chord
    corner = soften_around(SHARES[off.argmax(0)], CLOTH_SOFTNESS)
    along = np.vstack([np.zeros(360), np.cumsum(np.hypot(np.diff(taut, axis=0), np.diff(rise, axis=0)), 0)])
    far, high = np.empty_like(taut), np.empty_like(taut)
    for one in range(360):
        at = np.interp(SHARES, [0, fold, 1], [0, np.interp(corner[one], SHARES, along[:, one]), along[-1, one]]) if fold else SHARES * along[-1, one]
        far[:, one], high[:, one] = np.interp(at, along[:, one], taut[:, one]), np.interp(at, along[:, one], heights)
    return far, high


def hit_from_axis(corners, height):
    """Де промені від осі на цій висоті виходять крізь грані: номер променя, грані, відстань і ваги кутів."""
    crossed = np.flatnonzero((corners[..., 1].min(1) <= height) & (corners[..., 1].max(1) >= height))
    side = np.stack([np.sin(WAYS), np.zeros(360), np.cos(WAYS)], 1)
    sides = np.stack([corners[crossed, 1] - corners[crossed, 0], corners[crossed, 2] - corners[crossed, 0]], -1)
    start = np.array([0, height, DEEP]) - corners[crossed, 0]
    system = np.concatenate([np.broadcast_to(sides, (360, *sides.shape)), np.broadcast_to(-side[:, None, :, None], (360, len(crossed), 3, 1))], -1)
    system = system + np.eye(3) * 1e-12
    two, three, away = np.moveaxis(np.linalg.solve(system, np.broadcast_to(start[None, :, :, None], (360, len(crossed), 3, 1)))[..., 0], -1, 0)
    ray, one = np.nonzero((two >= 0) & (three >= 0) & (two + three <= 1) & (away > 0))
    return ray, crossed[one], away[ray, one], np.stack([1 - two - three, two, three], -1)[ray, one]


def clear_chords(spots, leather, under, heights):
    """Рідкі вершини різали б опуклість навпростець: на скільки кожну треба відсунути, щоб під гранню нічого не виступало."""
    points, index = np.unique(np.round(spots[leather], 5).reshape(-1, 3), axis=0, return_inverse=True)
    index, push, targets = index.reshape(-1, 3), np.zeros(len(points)), [cast_out(spots, under, height) for height in heights]
    way = turn_by(points)[0]
    side = np.stack([np.sin(way), np.zeros(len(way)), np.cos(way)], 1)
    for _ in range(ROUNDS):
        corners = (points + side * push[:, None])[index]
        need, held = np.zeros(len(points)), np.zeros(len(points))
        for height, target in zip(heights, targets):
            ray, face, away, shares = hit_from_axis(corners, height)
            worn = np.zeros(360)
            np.maximum.at(worn, ray, away)
            outer = away == worn[ray]
            lack = (target[ray] + CLEAR - away)[outer].clip(0)
            np.maximum.at(need, index[face[outer]], shares[outer] * (lack / (shares[outer] ** 2).sum(1))[:, None])
        push += need
        if need.max() < 1e-4:
            break
    return points, push


def smooth_push(points, push):
    """На густій сітці поштовх окремих вершин зморщив би шкіру: розводить його на сусідів."""
    apart = np.linalg.norm(points[:, None] - points, axis=2)
    wide = np.where(apart < 0.012, push, 0).max(1)
    near = np.exp(-((apart / 0.015) ** 2))
    return near @ wide / near.sum(1)


def push_out(points, push):
    def move(spots):
        far = np.linalg.norm(spots[:, None] - points, axis=2)
        near = 1 / (far**2 + 1e-9)
        near[far > np.sort(far, 1)[:, 2:3]] = 0
        way = turn_by(spots)[0]
        return spots + np.stack([np.sin(way), np.zeros(len(way)), np.cos(way)], 1) * (near @ push / near.sum(1))[:, None]

    return move


def shape_belt(ring, far, high, suit):
    """Стара поверхня пояса → нова: напрямок, висота на поясі та відступ від шкіри зберігаються."""
    rise = suit["high"] - suit["low"]
    steps = np.gradient(far, axis=0), np.gradient(high, axis=0)

    def move(spots):
        way, away = turn_by(spots)
        share = (spots[:, 1] - suit["low"]) / rise
        line = (share.clip(0, 1) * (len(SHARES) - 1)).clip(0, len(SHARES) - 1.001)
        low, part = line.astype(int), line % 1
        column = np.degrees(way) + 180
        left, across = np.floor(column).astype(int) % 360, column % 1
        at = lambda field: sum(field[low + up, (left + side) % 360] * (part if up else 1 - part) * (across if side else 1 - across) for up in (0, 1) for side in (0, 1))
        outward, upward = (at(step) for step in steps)
        length = np.hypot(outward, upward)
        off, past = (away - read_around(ring, way)) / length, (share - share.clip(0, 1)) * rise / length
        reach, height = at(far) + off * upward + past * outward, at(high) - off * outward + past * upward
        return np.stack([np.sin(way) * reach, height, np.cos(way) * reach + DEEP], 1)

    return move


def turn_normals(move, spots, normals):
    side = np.cross(normals, np.where(np.abs(normals[:, 1:2]) < 0.8, [[0.0, 1, 0]], [[1.0, 0, 0]]))
    up = np.cross(normals, side)
    turned = np.cross(*(move(spots + way * 5e-4) - move(spots - way * 5e-4) for way in (side, up)))
    return turned / np.linalg.norm(turned, axis=1, keepdims=True)


def read_parts(pack, suit):
    rows, spots, faces = read_rows(pack)
    rows["normals"] = rows["normals"].copy()
    leather, belt, hidden, ring = find_belt(rows, spots, faces, suit)
    cape, skirt = find_back_cloth(rows, spots, faces)
    return {"rows": rows, "spots": spots, "faces": faces, "leather": leather, "belt": belt, "hidden": hidden, "ring": ring, "cape": cape, "skirt": skirt}


def shift(parts, name, move):
    held, rows, spots = np.unique(parts["faces"][parts[name]]), parts["rows"], parts["spots"]
    rows["normals"][held] = np.round(turn_normals(move, spots[held], rows["normals"][held] / 127) * 127)
    spots[held] = move(spots[held])


def measure_leather(parts):
    """Радіус зовнішнього боку шкіри по висоті й напрямку."""
    leather = parts["faces"][parts["leather"]]
    low, high = np.ptp(parts["spots"][leather][..., 1]) * EDGE + parts["spots"][leather][..., 1].min(), parts["spots"][leather][..., 1].max()
    heights = np.linspace(low, high - (low - parts["spots"][leather][..., 1].min()), 27)
    rows = [cast_out(parts["spots"], leather, height) for height in heights]
    return heights, np.array([fill_around(row, row > 0) for row in rows])


def read_leather(leather, spots):
    heights, reach = leather
    line = np.interp(spots[:, 1], heights, np.arange(len(heights)))
    low = line.astype(int).clip(0, len(heights) - 2)
    column = np.degrees(turn_by(spots)[0]) + 180
    left, across = np.floor(column).astype(int) % 360, column % 1
    at = lambda row: reach[row, left] * (1 - across) + reach[row, (left + 1) % 360] * across
    return at(low) * (1 - line + low) + at(low + 1) * (line - low)


def find_trim(parts, sewn):
    """Облямівка — усе пришите, що лежить не посередині висоти шкіри; на детальному рівні вона з коротких клаптів."""
    piece, height = find_pieces(parts["spots"], parts["faces"])[sewn], parts["spots"][sewn, 1]
    low, high = np.quantile(parts["spots"][parts["faces"][parts["leather"]]][..., 1], (0, 1))
    is_along_edge = lambda one: abs(np.ptp(height[piece == one]) / 2 + height[piece == one].min() - (low + high) / 2) > (high - low) / 4
    return np.isin(piece, [one for one in np.unique(piece) if is_along_edge(one)])


def lift_buckle(parts, sewn, height_over):
    """Пряжка й заклепки лежать над шкірою так само високо, як до підтягування; облямівка лише не тоне."""
    way, away = turn_by(parts["spots"][sewn])
    sunk = (height_over - away + read_leather(measure_leather(parts), parts["spots"][sewn])).clip(0)
    sunk = np.where(find_trim(parts, sewn), sunk.clip(max=TRIM_LIFT), sunk)
    parts["spots"][sewn] += np.stack([np.sin(way), np.zeros(len(way)), np.cos(way)], 1) * sunk[:, None]
    return sunk


def read_weights(rows, corners):
    weights = np.zeros((len(corners), 256))
    for slot in range(4):
        np.add.at(weights, (np.arange(len(corners)), rows["boneIds"][corners, slot].astype(int)), rows["boneShares"][corners, slot] / 255)
    return weights


def find_holders(parts):
    """Точки лат і полотнини біля пояса з їхніми вагами."""
    held = np.unique(parts["faces"][~parts["belt"] & ~parts["hidden"]])
    spots, kinds = parts["spots"][held], parts["rows"]["kinds"][held, 0]
    low, high = np.quantile(parts["spots"][parts["faces"][parts["belt"]]][..., 1], (0, 1))
    held = held[np.isin(kinds, (STEEL, SATIN, LINEN)) & (np.abs(spots[:, 0]) < ARM) & (spots[:, 1] > low - HOLD_NEAR) & (spots[:, 1] < high + HOLD_NEAR)]
    return parts["spots"][held], read_weights(parts["rows"], held)


def hold_belt(parts, holders):
    """Кістки й ваги пояса — ті самі, що в поверхні під ним: у позі й русі він від неї не відходить."""
    belt, (near, weights) = np.unique(parts["faces"][parts["belt"]]), holders
    held = np.empty((len(belt), 256))
    for at in range(0, len(belt), 1000):
        apart = np.linalg.norm(parts["spots"][belt[at : at + 1000], None] - near, axis=2)
        closeness = np.exp(-(((apart - apart.min(1, keepdims=True)) / HOLD_NEAR) ** 2))
        held[at : at + 1000] = closeness @ weights / closeness.sum(1, keepdims=True)
    bones = np.argsort(-held, 1)[:, :4]
    shares = np.take_along_axis(held, bones, 1)
    shares = np.round(shares / shares.sum(1, keepdims=True) * 255).astype(int)
    shares[:, 0] += 255 - shares.sum(1)
    for name, values in (("boneIds", np.where(shares > 0, bones, 0)), ("boneShares", shares)):
        parts["rows"][name] = parts["rows"][name].copy()
        parts["rows"][name][belt] = values


def seat_belt(parts, suit, fine):
    """Підтягує полотнину, тоді саджає пояс; грубий рівень не щільніший за детальний."""
    slack = find_slack(parts)
    slack = {name: np.minimum(one, fine["slack"][name]) if fine else one for name, one in slack.items()}
    shift(parts, "cape", pull_cloth(slack["cape"], fade_cape))
    shift(parts, "skirt", pull_cloth(slack["skirt"], fade_skirt))
    sewn = np.unique(parts["faces"][parts["belt"] & ~parts["leather"]])
    height_over = turn_by(parts["spots"][sewn])[1] - read_leather(measure_leather(parts), parts["spots"][sewn])
    reach = np.maximum(find_reach(parts, suit), fine["reach"] if fine else 0)
    heights = suit["low"] + SHARES * (suit["high"] - suit["low"])
    shift(parts, "belt", shape_belt(parts["ring"], *spread_over(tighten_over(reach), heights, suit.get("corner")), suit))
    under = parts["faces"][~parts["belt"] & ~parts["hidden"]]
    points, push = clear_chords(parts["spots"], parts["faces"][parts["leather"]], under, heights)
    shift(parts, "belt", push_out(points, push if fine else smooth_push(points, push)))
    sunk = lift_buckle(parts, sewn, height_over)
    print(f"  полотнину підтягнуто до {max(one.max() for one in slack.values()) * 1000:.0f} мм, граней пояса {parts['belt'].sum()}, прибрано під ним {parts['hidden'].sum()}, відсунуто до {push.max() * 1000:.1f} мм, пряжку піднято до {sunk.max(initial=0) * 1000:.1f} мм")
    holders = fine["holders"] if fine else find_holders(parts)
    hold_belt(parts, holders)
    return {"slack": slack, "reach": reach, "holders": holders}


def build_pack(pack, parts):
    facts, read = pack
    rows = parts["rows"] | {"rests": quantize(parts["spots"], facts["offsetStep"]).reshape(-1, 3)}
    used, index = np.unique(parts["faces"][~parts["hidden"]], return_inverse=True)
    arrays = {name: Steps(rows[name][used], width) if name in ("rests", "uvs") else rows[name][used].reshape(-1) for name, width in WIDTHS.items()}
    arrays |= {"index": index.reshape(-1).astype(read("index").dtype), "hides": Steps(read("hides"))}
    return {name: value for name, value in facts.items() if name != "arrays"}, {name: arrays[name] if name in arrays else read(name) for name in facts["arrays"]}


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    for name in sys.argv[2:]:
        fine = None
        for level in range(4):
            path = wear / f"{name}-{level}.bin"
            pack = read_pack(path)
            parts = read_parts(pack, SUITS[name])
            seated = seat_belt(parts, SUITS[name], fine)
            fine = fine or seated
            print(path.stem, write_pack(path, *build_pack(pack, parts))["bytes"], "байтів")
