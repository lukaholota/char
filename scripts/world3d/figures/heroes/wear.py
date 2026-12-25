"""Частини гардероба: річ збирається з тканин, кожна знає, за що тримається; далі затінення, рівні деталізації й прив'язка.

python wear.py bake <модуль> [частина…]   → cut/wear-<частина>-*.bin
python wear.py bind <public/world3d/figures/wear> [частина…]
"""
import importlib
import json
import sys
from pathlib import Path

import numpy as np

from lab_write import CUT, LAB

LEVELS = 4


def list_vertices(mask_or_ids):
    ids = np.asarray(mask_or_ids)
    return np.flatnonzero(ids).astype(np.uint16) if ids.dtype == bool else ids.astype(np.uint16)


class Part:
    """pieces — [(тканина, тримач)]; budget — трикутники за рівнями; hides — шкіра, якої не видно.

    space="head" — скроєно на голову в її власному просторі; tail — суглоби хвоста від таза до кінчика;
    more — додаткові відомості для гри (очі, стиснене волосся).
    """

    def __init__(self, slot, pieces, hides, budget, cape=None, space=None, tail=None, more={}):
        self.slot, self.pieces, self.hides, self.budget, self.cape, self.space, self.tail, self.more = slot, pieces, list_vertices(hides), budget, cape, space, tail, more


class Tail:
    """Один ланцюжок кісток уздовж хвоста; перша тримається за таз."""

    def __init__(self, nodes, body):
        self.body, self.nodes, self.chains, self.links = body, np.asarray(nodes, float), 1, len(nodes) - 1

    def list_bones(self):
        start, pelvis = len(self.body.names), self.body.bone("pelvis")
        return [{"name": f"tail_{at}", "parent": start + at - 1 if at else pelvis, "head": self.nodes[at].round(5).tolist(), "tail": self.nodes[at + 1].round(5).tolist()} for at in range(self.links)]

    def weigh(self, spots):
        fine = np.linspace(0, self.links, self.links * 40 + 1)
        path = np.stack([np.interp(fine, range(self.links + 1), self.nodes[:, axis]) for axis in range(3)], 1)
        near = np.concatenate([np.linalg.norm(part[:, None] - path[None], axis=2).argmin(1) for part in np.array_split(spots, len(spots) // 4000 + 1)])
        along = fine[near] - 0.5
        weights, rows = np.zeros((len(spots), len(self.body.names) + self.links)), np.arange(len(spots))
        low, share = np.floor(along).astype(int), along - np.floor(along)
        # -1 — корінь, що сидить на тазі.
        columns = np.array([self.body.bone("pelvis"), *range(len(self.body.names), len(self.body.names) + self.links)])
        np.add.at(weights, (rows, columns[np.clip(low + 1, 0, self.links)]), 1 - share)
        np.add.at(weights, (rows, columns[np.clip(low + 2, 0, self.links)]), share)
        return weights


def save_baked(name, part, arrays):
    for key, kind in {"spots": "<f4", "normals": "<f4", "uvs": "<f4", "kinds": "u1", "shades": "u1", "index": "<u4", "parts": "<u2"}.items():
        np.asarray(arrays[key]).astype(kind).tofile(CUT / f"wear-{name}-{key}.bin")
    facts = {"slot": part.slot, "budget": part.budget, "holds": [hold for _, hold in part.pieces], "more": {**part.more, **({"space": part.space} if part.space else {})}}
    (CUT / f"wear-{name}.json").write_text(json.dumps(facts))
    np.savez(CUT / f"wear-{name}.npz", hides=part.hides, **({"cape": part.cape} if part.cape is not None else {}), **({"tail": part.tail} if part.tail is not None else {}))


def bake(module, wanted):
    from bake_suit import body_part, fix_uv, shade, wear
    from tailor import Dummy

    body = Dummy()
    skin, faces = body_part(body)
    head = np.load(LAB / "head.npz")["v"], body.hf
    for name, make in importlib.import_module(module).PARTS.items():
        if wanted and name not in wanted:
            continue
        part = make(body)
        V, N, U, F, K, P, at = [], [], [], [], [], [], 0
        for number, (cloth, _) in enumerate(part.pieces):
            v, n, u, f, _k = fix_uv(cloth)
            kinds = np.zeros(len(v))
            kinds[f.reshape(-1)] = np.repeat(cloth.k, 3)
            V.append(v), N.append(n), U.append(u), F.append(f + at), K.append(kinds), P.append(np.full(len(v), number))
            at += len(v)
        V, N, U, F, K, P = [np.concatenate(x) for x in (V, N, U, F, K, P)]
        under, under_faces = head if part.space else (skin, faces)
        walls = np.concatenate([V, under]), np.concatenate([F, under_faces + len(V)])
        dark = shade(V, N, *walls)
        shades = np.stack([dark * 255, wear(V, N, F) * 127.5 + 127.5], 1).round()
        save_baked(name, part, {"spots": V, "normals": N, "uvs": U, "kinds": K, "shades": shades, "index": F, "parts": P})
        print(name, len(V), "вершин", len(F), "трикутників", flush=True)


def weigh(hold, spots, body, cape):
    """Тримач — рядок або [рядок, кістки…]: body, only, bone, belt, skirt, cape, loose."""
    from bind_parts import even_out, limit_bones, smooth

    kind, *bones = [hold] if isinstance(hold, str) else hold
    weights = np.zeros((len(spots), len(body.names) + (cape.chains * cape.links if cape else 0)), np.float32)
    own = weights[:, : len(body.names)]
    if kind == "tail":
        return cape.weigh(spots)
    if kind == "cape":
        return even_out(cape.weigh(spots), spots)
    if kind == "bone":
        own[:, body.bone(bones[0])] = 1
        return weights
    if kind == "belt":
        # Нижній ремінь лежить на полах і рухається з ними, інакше пола його накриває.
        low = smooth(1.005, 0.975, spots[:, 1])[:, None]
        return weigh(["only", "pelvis", "spine_01"], spots, body, cape) * (1 - low) + weigh("skirt", spots, body, cape) * low
    if kind == "skirt":
        # Поділ іде за тазом, нижче — за стегнами, під коліном — за гомілкою свого боку; між ногами боки змішані. Не більше чотирьох кісток на точку.
        # Пола рухається не менше за ногу під нею, інакше підняте стегно пробиває тканину.
        leg = body.spread(spots, 60, 0.05)[:, [at for at, name in enumerate(body.names) if name.startswith(("thigh", "calf", "foot", "ball"))]].sum(1)
        left, low, knee = smooth(-0.11, 0.11, spots[:, 0]), np.maximum(smooth(0.98, 0.72, spots[:, 1]) * 0.92, leg), smooth(0.62, 0.28, spots[:, 1]) * 0.55
        own[:, body.bone("pelvis")] = 1 - low
        for side, share in (("l", left), ("r", 1 - left)):
            shin = low * knee * share * smooth(0.5, 1, share)
            own[:, body.bone(f"calf_{side}")] = shin
            own[:, body.bone(f"thigh_{side}")] = low * share - shin
        return weights
    own[:] = body.spread(spots, 60, 0.07) if kind == "loose" else body.spread(spots)
    if bones:
        own[:] = limit_bones(own, body, *bones)
    return even_out(weights, spots) if kind == "loose" else weights


def bind(out, wanted):
    import bind_parts as old
    from binary_pack import Steps, quantize, write_pack

    body = old.Body()
    for facts_file in sorted(CUT.glob("wear-*.json")):
        name = facts_file.stem[5:]
        if wanted and name not in wanted:
            continue
        facts, extra = json.loads(facts_file.read_text()), np.load(CUT / f"wear-{name}.npz")
        cape = old.Cape(extra["cape"], body) if "cape" in extra.files else Tail(extra["tail"], body) if "tail" in extra.files else None
        read = lambda key, kind, width=1: np.fromfile(CUT / f"wear-{name}-{key}.bin", kind).reshape(-1, width)
        spots, parts, holds = read("spots", "<f4", 3).astype(float), read("parts", "<u2")[:, 0], facts["holds"]
        weights = np.zeros((len(spots), len(body.names) + (cape.chains * cape.links if cape else 0)), np.float32)
        for hold in {json.dumps(hold) for hold in holds}:
            mine = np.array([json.dumps(one) == hold for one in holds])[parts]
            weights[mine] = weigh(json.loads(hold), spots[mine], body, cape)
        old.stiffen_small_parts(weights, spots, parts, len(holds))
        sizes = []
        for level in range(LEVELS):
            keep, index = read(f"lod{level}-keep", "<u4")[:, 0], read(f"lod{level}-index", "<u4")[:, 0]
            look_facts, look = old.pack_look(f"wear-{name}", keep)
            more = {"extras": cape.list_bones(), "links": cape.links} if cape else {}
            made = write_pack(out / f"{name}-{level}.bin", {"slot": facts["slot"], "offsetStep": old.OFFSET_STEP, **facts.get("more", {}), **more, **look_facts}, {
                "rests": Steps(quantize(spots[keep], old.OFFSET_STEP), 3), **old.pick_strongest(weights[keep]), **look, "index": index.astype(np.uint16 if len(keep) < 65536 else np.uint32), "hides": Steps(extra["hides"]),
            })
            sizes.append(round(made["bytes"] / 1024))
        print(name, sizes, "КіБ", flush=True)


if __name__ == "__main__":
    task, target, *names = sys.argv[1:]
    if task == "bake":
        bake(target, names)
    else:
        bind(Path(target), names)
