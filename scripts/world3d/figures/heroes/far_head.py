"""Далекі рівні голови (2 і 3) з готового рівня 0: спрощення бачить форму й світло пʼяти облич разом, а не самої основи.

far_head.py cut <figures>   — вихідні для `export_lods.ts head-far`
far_head.py pack <figures>  — human-{2,3}.bin і зсуви всіх облич: зрізи рівня 0
"""
import sys
from pathlib import Path

import numpy as np

LOOKS = [
    {"human": 1, "ears_round": 1}, {"woman": 1, "ears_round": 1}, {"human": 1, "ears_long": 1, "face-elf": 1},
    {"human": 1, "ears_round": 1, "dwarf": 1, "face-dwarf": 1}, {"human": 1, "ears_long": .5, "orc": 1, "face-orc": 1},
]
LEVELS = {2: "head-far-lod1", 3: "head-far-lod2"}
MOUTH, WING, BRIDGE = ((0, .696, .152), (.034, .019, .024)), ((.015, .727, .150), (.013, .013, .016)), ((0, .765, .15), (.016, .03, .03))
SCALP_CARE = 2.5
RING, CORNER, LIPS = 1.25, ((1.02, -.22, .3), (.14, .22, .3)), ((0, .696, .15), (.030, .009, .035))


def hold_lids(v, eyes, width):
    """Край повік: по стовпчиках найбільший просвіт між точками, що лежать на оці, і все в межах width від нього."""
    rim = np.zeros(len(v), bool)
    for eye in eyes:
        rest = (v - eye["center"]) / eye["radius"]; far = np.linalg.norm(rest, axis=1); near = np.flatnonzero((far > .99) & (far < 1.13) & (rest[:, 2] > .2))
        for middle in np.arange(-.95, .95, .03):
            here = near[np.abs(rest[near, 0] - middle) < .03]; here = here[np.argsort(rest[here, 1])]
            if len(here) < 6: continue
            height = rest[here, 1]; gap = int(np.diff(height).argmax())
            if height[gap + 1] - height[gap] > .09: rim[here[(height > height[gap] - width) & (height < height[gap + 1] + width)]] = True
    return rim


def hold_outer_corners(v, eyes):
    """Зовнішній куточок ока: без нього намальований край вій розтягується смужкою на щоку."""
    rests = [(v - eye["center"]) / eye["radius"] * [np.sign(eye["center"][0]), 1, 1] for eye in eyes]
    return np.any([(np.abs((rest - CORNER[0]) / CORNER[1]) < 1).all(1) & (np.linalg.norm(rest, axis=1) > 1) for rest in rests], 0)


def hold_rings(v, eyes):
    """Кільця повік і губ разом із куточками: що лишилося від них на рівні 2, те стоїть і на рівні 3."""
    lids = [(np.linalg.norm(v - eye["center"], axis=1) < eye["radius"] * RING) & (v[:, 2] > eye["center"][2]) for eye in eyes]
    return np.any([*lids, (np.abs((v - LIPS[0]) / LIPS[1]) < 1).all(1)], 0)


def weigh_care(rests, eye):
    """Наскільки дорожчий злам світла: повіки, рот, крила носа й перенісся проти щік, потилиця й шия дешевші."""
    side = np.abs(rests[:, :1]) * [1, 0, 0] + rests * [0, 1, 1]
    center, radius = np.array(eye["center"]), eye["radius"]
    brow = (center + [0, .022, .015], (.026, .010, .03))
    features = np.maximum.reduce([np.clip(1.6 - np.linalg.norm((side - middle) / size, axis=1), 0, .6) / .6 for middle, size in (MOUTH, WING, BRIDGE, brow)])
    lids = np.clip(1.9 - np.linalg.norm((side - center) / radius, axis=1), 0, .5) / .5
    front = np.clip((rests[:, 2] - .02) / .05, 0, 1) * np.clip((rests[:, 1] - .62) / .03, 0, 1)
    return np.maximum.reduce([.3 + .7 * front, 2 * features, 2 * lids])


def smooth(spots, faces):
    normals, corners = np.zeros_like(spots), spots[faces]
    turned = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    for corner in range(3): np.add.at(normals, faces[:, corner], turned)
    return normals / np.maximum(np.linalg.norm(normals, axis=1), 1e-12)[:, None]


def list_shape_packs(folder):
    for path in sorted(folder.glob("*-0.bin")):
        facts, read = read_pack(path)
        if "morphs" in facts and "-expressions-" not in path.name: yield path, facts, read


def shape_looks(folder, rests):
    looks = [rests.copy() for _ in LOOKS]
    for path, facts, read in list_shape_packs(folder):
        if not path.name.startswith("human-"): continue
        ids, moves = read("ids"), read("moves").reshape(-1, 3) * facts["step"]
        for name, (at, count) in facts["morphs"].items():
            for spots, shares in zip(looks, LOOKS): spots[ids[at:at + count]] += moves[at:at + count] * shares.get(name, 0)
    return looks


def cut_inputs(folder, cut):
    facts, read = read_pack(folder / "human-0.bin")
    rests, corners, index = read("rests").reshape(-1, 3) * facts["restStep"], read("corners"), read("index")
    faces = corners[index.reshape(-1, 3).astype(int)]
    base, own, care = read("normals").reshape(-1, 3) / 127, smooth(rests, faces), weigh_care(rests, facts["eyes"][0])[:, None]
    looks, lights = shape_looks(folder, rests), []
    for spots in looks:
        light = base + smooth(spots, faces) - own
        lights.append((light / np.linalg.norm(light, axis=1)[:, None] * care)[corners])
    for name, values, kind in (
        ("spots", looks[0][corners], "f4"), ("normals", np.concatenate([*lights, read("scalp")[:, None] / 255 * SCALP_CARE], 1), "f4"),
        ("index", index, "u4"), ("held", ((hold_lids(rests, facts["eyes"], .005) | hold_outer_corners(rests, facts["eyes"])) * 2 + hold_rings(rests, facts["eyes"]) * 4)[corners], "u1"),
    ): np.ascontiguousarray(values, kind).tofile(cut / f"head-far-{name}.bin")


def slice_shapes(facts, read, used, count):
    place = np.full(count, -1); place[used] = np.arange(len(used))
    ids, moves, layout, at = place[read("ids")], read("moves").reshape(-1, 3), {}, 0
    for name, (start, size) in facts["morphs"].items():
        kept = int((ids[start:start + size] >= 0).sum()); layout[name] = [at, kept]; at += kept
    return {**{key: value for key, value in facts.items() if key != "arrays"}, "morphs": layout}, {"ids": Steps(ids[ids >= 0]), "moves": Steps(moves[ids >= 0], 3)}


def slice_head(facts, read, keep, index):
    corners, arrays = read("corners"), {}
    used, spot_of = np.unique(corners[keep], return_inverse=True)
    for name, layout in facts["arrays"].items():
        values = {"corners": spot_of, "index": index}.get(name, read(name))
        if name in ("uvs", "scalp"): values = values.reshape(len(corners), -1)[keep].ravel()
        elif name not in ("corners", "index", "hides"): values = values.reshape(int(corners.max()) + 1, -1)[used].ravel()
        arrays[name] = Steps(values, layout["width"]) if layout["type"] == "steps" else values
    return used, {key: value for key, value in facts.items() if key != "arrays"}, arrays


def pack_levels(folder, cut):
    facts, read = read_pack(folder / "human-0.bin"); count = int(read("corners").max()) + 1
    for level, name in LEVELS.items():
        keep, index = (np.fromfile(cut / f"{name}-{part}.bin", "<u4") for part in ("keep", "index"))
        used, own, arrays = slice_head(facts, read, keep, index)
        made = [write_pack(folder / f"human-{level}.bin", own, arrays)]
        made += [write_pack(path.with_name(path.name.replace("-0.bin", f"-{level}.bin")), *slice_shapes(shape, take, used, count)) for path, shape, take in list_shape_packs(folder)]
        print(f"рівень {level}: {len(index) // 3} трикутників,", " ".join(f"{pack['file']} {pack['bytes']}" for pack in made))


if __name__ == "__main__":
    from lab_write import CUT
    from binary_pack import Steps, read_pack, write_pack
    {"cut": cut_inputs, "pack": pack_levels}[sys.argv[1]](Path(sys.argv[2]) / "head", CUT)
