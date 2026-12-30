"""Тіло героя: сітка hm08, скелет, морфи статури."""
from pathlib import Path

import numpy as np

import morphs
from hands import put_on_hands
from binary_pack import Steps, quantize, write_pack
from makehuman import BODY_VERTICES, Mesh, read_bones, read_joint_sources, read_obj, read_target, read_weights
from sculpt_body import sculpt_extremes

SPOT_STEP = 0.0001
# Півміліметра на вагу морфа не видно під одягом, а файли на третину легші.
MORPH_STEP = 0.0005
SMALLEST_MOVE = 0.00012
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
CALM_ROUNDS = 5


def build_body(packs: Path, out: Path) -> list:
    data = packs / "mpfb/data"
    base = put_on_hands(read_obj(data / "3dobjs/base.obj"), data, packs)
    rig = data / "rigs/standard"
    bones = read_bones(rig / "rig.game_engine.json", read_joint_sources(base))
    weights = calm_hand_weights(base, bones, read_weights(rig / "weights.game_engine.json", bones, len(base.spots)))
    used = find_used_vertices(bones, len(base.spots))
    files = [write_core(out, base, bones, weights)]
    for sex, moves in read_bodies(data / "targets", len(base.spots)).items():
        usual = base.spots + moves["averagemuscle/averageweight"] + moves["caucasian"]
        moves |= sculpt_extremes(usual, bones, weights, sex == "female")
        files.append(write_morphs(out / f"body-{sex}.bin", moves, used))
    files.append(write_morphs(out / "traits.bin", read_traits(data / "targets", morphs.BODY_TRAITS, len(base.spots)), used))
    return files


def find_links(base: Mesh) -> np.ndarray:
    return np.unique(np.sort([pair for face, group in zip(base.faces, base.groups) if group == "body" for pair in zip([c[0] for c in face], [c[0] for c in face[1:] + face[:1]])], axis=1), axis=0)


def calm_hand_weights(base: Mesh, bones: list, weights: np.ndarray) -> np.ndarray:
    """У перетинках пальців сусідні точки трималися різних кісток, і складка рвалася: розмиваємо лише такі місця."""
    fingers = [at for at, bone in enumerate(bones) if bone.name.split("_")[0] in FINGERS]
    links = find_links(base)
    links = links[weights[links][:, :, fingers].sum((1, 2)) > 0.02]
    a, b = np.concatenate([links, links[:, ::-1]]).T
    pull = 1 / np.linalg.norm(base.spots[a] - base.spots[b], axis=1)
    calm = weights / np.maximum(weights.sum(1, keepdims=True), 1e-9)
    total = np.bincount(a, pull, len(calm))
    jump = np.zeros(len(calm))
    np.maximum.at(jump, a, np.abs(calm[a] - calm[b]).sum(1) / 2)
    for _ in range(2):
        np.maximum.at(jump, a, jump[b] * 0.8)
    share = np.clip((jump - 0.2) / 0.25, 0, 1)[:, None] * 0.6
    for _ in range(CALM_ROUNDS):
        around = np.zeros_like(calm)
        np.add.at(around, a, calm[b] * pull[:, None])
        calm += share * (around / np.maximum(total, 1e-9)[:, None] - calm) * (total > 0)[:, None]
    return calm


def find_used_vertices(bones: list, count: int) -> np.ndarray:
    """Крім тіла, у сітці є викрійки одягу: з допоміжних точок потрібні лише ті, що тримають суглоби."""
    used = np.arange(count) < BODY_VERTICES
    for bone in bones:
        used[[*bone.head, *bone.tail]] = True
    return used


def write_core(out: Path, base: Mesh, bones: list, weights: np.ndarray) -> dict:
    faces = [face for face, group in zip(base.faces, base.groups) if group == "body"]
    corners, uvs, index = split_seams(faces, base.uvs)
    ids, shares = pick_influences(weights)
    names = [bone.name for bone in bones]
    facts = {"spotStep": SPOT_STEP, "body": BODY_VERTICES, "ground": read_joint_sources(base)["joint-ground"],
             "bones": [{"name": bone.name, "parent": names.index(bone.parent) if bone.parent else -1, "head": bone.head, "tail": bone.tail} for bone in bones]}
    return write_pack(out / "core.bin", facts, {"spots": Steps(quantize(base.spots, SPOT_STEP), 3), "corners": Steps(corners), "uvs": quantize_uvs(uvs), "index": Steps(index), "boneIds": ids, "boneShares": shares})


def split_seams(faces: list, uvs: np.ndarray) -> tuple:
    """Вершина з двома UV стає двома вершинами для малювання; corners каже, з якої вона точки тіла."""
    seen, corners, found_uvs, index = {}, [], [], []
    for face in faces:
        ring = []
        for corner in face:
            if corner not in seen:
                seen[corner] = len(corners)
                corners.append(corner[0])
                found_uvs.append(uvs[corner[1]] if corner[1] >= 0 else (0, 0))
            ring.append(seen[corner])
        index += [spot for at in range(1, len(ring) - 1) for spot in (ring[0], ring[at], ring[at + 1])]
    return np.array(corners), np.array(found_uvs), np.array(index)


def quantize_uvs(uvs: np.ndarray) -> np.ndarray:
    return np.round(np.clip(uvs, 0, 1) * 65535).astype(np.uint16)


def pick_influences(weights: np.ndarray) -> tuple:
    ids = np.argsort(-weights, axis=1)[:, :4]
    shares = np.take_along_axis(weights, ids, axis=1)
    totals = shares.sum(axis=1, keepdims=True)
    shares = np.round(np.divide(shares, totals, out=np.zeros_like(shares), where=totals > 0) * 255)
    shares[:, 0] += np.where(totals[:, 0] > 0, 255 - shares.sum(axis=1), 0)
    return ids.astype(np.uint8), shares.astype(np.uint8)


def read_bodies(targets: Path, count: int) -> dict:
    bodies = {sex: {} for sex in morphs.SEXES}
    for name, path in morphs.list_macros().items():
        sex, key = name.split("/", 1)
        bodies[sex][key] = morphs.read_macro(targets, path, count)
    bodies["female"]["mincup"] = read_target(targets / "breast/female-young-averagemuscle-averageweight-mincup-averagefirmness.target.gz", count)
    return bodies


def read_traits(targets: Path, traits: dict, count: int) -> dict:
    return {f"{name}{sign}": morphs.read_side(targets, sides[at], count) for name, sides in traits.items() for at, sign in enumerate("-+")}


def write_morphs(path: Path, moves: dict, used: np.ndarray) -> dict:
    layout, ids, steps, at = {}, [], [], 0
    for name, move in moves.items():
        touched = np.flatnonzero((np.abs(move).max(axis=1) > SMALLEST_MOVE) & used)
        layout[name] = [at, len(touched)]
        at += len(touched)
        ids.append(touched)
        steps.append(quantize(move[touched], MORPH_STEP))
    return write_pack(path, {"step": MORPH_STEP, "morphs": layout}, {"ids": Steps(np.concatenate(ids)), "moves": Steps(np.concatenate(steps), 3)})

