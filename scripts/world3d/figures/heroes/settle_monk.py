"""python settle_monk.py <тека wear із щойно спеченими monk-gi й monk-wraps> <public/world3d/figures>
Кладе кімоно й нарукавник монаха до гри, рівні 0–3, без нових вершин: рукав від ліктя гнеться за нарукавником,
обмотка під рукавом лягає на шкіру, а сховану верхньою полою нижню не малюємо. У бігу й замаху вони протикали одне одного."""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from trimesh.triangles import closest_point, points_to_barycentric

KINDS = {"u8": np.uint8, "i8": np.int8, "u16": np.uint16, "u32": np.uint32}
ELBOW, RIM = (0.30, 0.36), 0.05
BELOW_CUFF, BLEND, THIN, KEPT = 0.015, 0.02, 0.0025, 0.3
SKIN_SHARE = 0.5  # рукав гі тримається на старих вагах обмотки: з чистими вагами шкіри зав'язка вилазить у бігу


def open_pack(path):
    raw = gzip.decompress(path.read_bytes())
    size = struct.unpack("<I", raw[:4])[0]
    return json.loads(raw[4 : 4 + size]), raw[4 + size :]


def read(pack, name):
    facts, raw = pack
    kind, at, count, width = (facts["arrays"][name].get(key, 1) for key in ("type", "at", "count", "width"))
    if kind != "steps":
        return np.frombuffer(raw, KINDS[kind], count, at)
    low = np.frombuffer(raw, np.uint8, 2 * count, at).astype(int)
    folded = low[:count] | (low[count:] << 8)
    return np.where(folded & 1, -(folded + 1) // 2, folded // 2).reshape(width, -1).cumsum(1).T


def read_mesh(pack):
    return read(pack, "rests") * pack[0]["offsetStep"], read(pack, "index").reshape(-1, 3).astype(int), read(pack, "boneIds").reshape(-1, 4), read(pack, "boneShares").reshape(-1, 4)


def find_pieces(spots, faces):
    joined = np.unique(np.round(spots * 2e4).astype(int), axis=0, return_inverse=True)[1].reshape(-1)
    links = joined[np.r_[faces[:, :2], faces[:, 1:]]]
    count = joined.max() + 1
    return connected_components(coo_matrix((np.ones(len(links)), links.T), (count, count)), directed=False)[1][joined]


def pick_pieces(spots, pieces, fits):
    return np.isin(pieces, [one for one in np.unique(pieces) if fits(spots[pieces == one])])


def ease(low, high, value):
    share = np.clip((value - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def spread_shares(bones, shares):
    whole = np.zeros((len(bones), 256))
    np.add.at(whole, (np.arange(len(bones))[:, None], bones), shares / shares.sum(1, keepdims=True))
    return whole


def pick_strongest(whole):
    bones = np.argsort(-whole, axis=1, kind="stable")[:, :4]
    exact = np.take_along_axis(whole, bones, 1)
    exact *= 255 / exact.sum(1, keepdims=True)
    shares = np.floor(exact + 1e-9).astype(int)
    order, left = np.argsort(shares - exact, axis=1, kind="stable"), 255 - shares.sum(1)
    for rank in range(4):
        shares[np.arange(len(shares)), order[:, rank]] += left > rank
    return np.where(shares > 0, bones, 0).astype(np.uint8), shares.astype(np.uint8)


def follow_forearm(spots, pieces, bones, shares, wraps):
    """Ваги трьох найближчих точок нарукавника, за відстанню."""
    bones, shares = bones.copy(), shares.copy()
    under, _, under_bones, under_shares = wraps
    lent = spread_shares(under_bones, under_shares)
    for side in (1, -1):
        out = side * spots[:, 0]
        mine = np.flatnonzero(pick_pieces(spots, pieces, lambda own: (side * own[:, 0]).max() > 0.49 and (side * own[:, 0]).min() > 0.1) & (out > ELBOW[0]))
        same = np.flatnonzero(side * under[:, 0] > 0)
        gaps, near = cKDTree(under[same]).query(spots[mine], 3)
        pull = 1 / np.maximum(gaps, 1e-5)
        target = (lent[same[near]] * (pull / pull.sum(1, keepdims=True))[..., None]).sum(1)
        share = ease(*ELBOW, out[mine])[:, None]
        bones[mine], shares[mine] = pick_strongest(spread_shares(bones[mine], shares[mine]) * (1 - share) + target * share)
    return bones, shares


def drop_buried_flap(spots, faces, pieces, whole_spots, whole_pieces):
    """Верхня пола лягає від x −0.15 до 0.26; міряємо до її бічних країв на докладному зразку."""
    is_low = lambda own: own[:, 0].min() < -0.235 and own[:, 1].max() < 1.06
    is_top = lambda own: -0.16 < own[:, 0].min() < -0.145 and own[:, 0].max() > 0.25 and own[:, 1].max() < 1.06
    turn = lambda spot: np.arctan2(spot[:, 0], spot[:, 2] - 0.03)
    top = whole_spots[pick_pieces(whole_spots, whole_pieces, is_top)]
    heights = np.linspace(0.70, 1.03, 34)
    rows = [turn(top[np.abs(top[:, 1] - height) < 0.008]) for height in heights]
    first, last = (np.interp(spots[:, 1], heights, [pick(row) for row in rows]) for pick in (np.min, np.max))
    rim = RIM / np.hypot(spots[:, 0], spots[:, 2] - 0.03)
    buried = pick_pieces(spots, pieces, is_low) & (turn(spots) > first + rim) & (turn(spots) < last - rim)
    return faces[~buried[faces].all(1)]


def pack_steps(values):
    changes = np.diff(values.astype(int), axis=0, prepend=0).T.reshape(-1)
    folded = np.where(changes >= 0, changes * 2, -changes * 2 - 1)
    assert folded.max() < 65536
    return np.r_[folded & 255, folded >> 8]


def write_pack(path, pack, changed):
    facts, raw = pack
    blocks, at = [], 0
    for name, layout in facts["arrays"].items():
        size = layout["count"] * {"steps": 2, "u16": 2, "u32": 4}.get(layout["type"], 1)
        block = raw[layout["at"] : layout["at"] + size]
        if name in changed:
            block = pack_steps(changed[name]).astype(np.uint8).tobytes() if layout["type"] == "steps" else changed[name].astype(KINDS[layout["type"]]).tobytes()
            layout["count"] = changed[name].size
        layout["at"] = at
        block += b"\0" * (-len(block) % 4)
        blocks.append(block)
        at += len(block)
    header = json.dumps(facts, separators=(",", ":")).encode()
    header += b" " * (-(4 + len(header)) % 4)
    path.write_bytes(gzip.compress(struct.pack("<I", len(header)) + header + b"".join(blocks), 9, mtime=0))


def open_skin(figures):
    core, author = open_pack(figures / "core.bin"), open_pack(figures / "author.bin")
    spots = read(core, "spots") * core[0]["spotStep"]
    raw = spots.copy()
    moves = read(author, "moves").reshape(-1, 3) * author[0]["step"]
    spots[: len(moves)] += moves
    faces = read(core, "corners").reshape(-1)[read(core, "index").reshape(-1, 3)]
    faces = faces[(faces < len(moves)).all(1)]
    lent = spread_shares(read(core, "boneIds").reshape(-1, 4), np.maximum(read(core, "boneShares").reshape(-1, 4), 0))
    near = cKDTree(raw[: len(moves)])
    joints = {bone["name"]: raw[bone["head"]].mean(0) for bone in core[0]["bones"]}
    joints = {name: spot + moves[near.query(spot, 24)[1]].mean(0) for name, spot in joints.items()}
    return spots, faces, lent, joints


def find_foot(skin, spots):
    skin_spots, faces, lent, _ = skin
    corners = skin_spots[faces]
    near = cKDTree(corners.mean(1)).query(spots, 24)[1]
    feet = closest_point(corners[near].reshape(-1, 3, 3), np.repeat(spots, 24, 0)).reshape(-1, 24, 3)
    best = np.linalg.norm(feet - spots[:, None], axis=2).argmin(1)
    row = np.arange(len(spots))
    feet, hit = feet[row, best], near[row, best]
    weigh = np.clip(points_to_barycentric(corners[hit], feet), 0, 1)
    return feet, (lent[faces[hit]] * weigh[..., None]).sum(1)


def find_cuff(robe, elbow, along):
    spots, faces, *_ = robe
    pieces = find_pieces(spots, faces)
    sleeve = spots[pick_pieces(spots, pieces, lambda own: own[:, 0].max() > 0.49 and own[:, 0].min() > 0.1)]
    return ((sleeve - elbow) @ along).max()


def press_wraps(mesh, skin, cuff):
    spots, _, bones, shares = mesh
    spots, bones, shares = spots.copy(), bones.copy(), shares.copy()
    for side in "lr":
        elbow, wrist = (skin[3][f"{name}_{side}"] for name in ("lowerarm", "hand"))
        along = (wrist - elbow) / np.linalg.norm(wrist - elbow)
        far = (spots - elbow) @ along
        mine = np.flatnonzero((spots[:, 0] * elbow[0] > 0) & (far < cuff - BELOW_CUFF))
        share = ease(0, BLEND, cuff - BELOW_CUFF - far[mine])[:, None]
        feet, lent = find_foot(skin, spots[mine])
        gap = np.linalg.norm(spots[mine] - feet, axis=1, keepdims=True)
        thin = np.minimum(gap, THIN + KEPT * gap)
        spots[mine] += (feet - spots[mine]) * share * (1 - thin / np.maximum(gap, 1e-9))
        lean = share * SKIN_SHARE
        bones[mine], shares[mine] = pick_strongest(spread_shares(bones[mine], shares[mine]) * (1 - lean) + lent * lean)
    return spots, bones, shares


def settle_gi(raw, target):
    wraps, whole = (read_mesh(open_pack(raw / f"{part}-0.bin")) for part in ("monk-wraps", "monk-gi"))
    whole_pieces = find_pieces(*whole[:2])
    for level in range(4):
        pack = open_pack(raw / f"monk-gi-{level}.bin")
        spots, faces, bones, shares = read_mesh(pack)
        pieces = find_pieces(spots, faces)
        bones, shares = follow_forearm(spots, pieces, bones, shares, wraps)
        kept = drop_buried_flap(spots, faces, pieces, whole[0], whole_pieces)
        write_pack(target / f"monk-gi-{level}.bin", pack, {"boneIds": bones, "boneShares": shares, "index": kept.reshape(-1)})


def settle_wraps(raw, target, skin):
    elbow, wrist = skin[3]["lowerarm_l"], skin[3]["hand_l"]
    cuff = find_cuff(read_mesh(open_pack(raw / "monk-gi-0.bin")), elbow, (wrist - elbow) / np.linalg.norm(wrist - elbow))
    for level in range(4):
        pack = open_pack(raw / f"monk-wraps-{level}.bin")
        spots, bones, shares = press_wraps(read_mesh(pack), skin, cuff)
        write_pack(target / f"monk-wraps-{level}.bin", pack, {"rests": np.round(spots / pack[0]["offsetStep"]), "boneIds": bones, "boneShares": shares})


if __name__ == "__main__":
    raw, figures = map(Path, sys.argv[1:])
    settle_gi(raw, figures / "wear")
    settle_wraps(raw, figures / "wear", open_skin(figures))
