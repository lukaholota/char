"""Частини гардероба: річ збирається з тканин, кожна знає, за що тримається; далі затінення, рівні деталізації й прив'язка.

python wear.py bake <модуль> [частина…]   → cut/wear-<частина>-*.bin
python wear.py bind <public/world3d/figures/wear> [частина…]
"""
import importlib
import json
import sys
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from lab_write import CUT, LAB

LEVELS = 4
# Під цими речами шкіра й нижній одяг не видні.
COVERING = ("torso", "cloak")
# velvet, wool, cloak
CLOTHS = (0, 4, 5)


def list_vertices(mask_or_ids):
    ids = np.asarray(mask_or_ids)
    return np.flatnonzero(ids).astype(np.uint16) if ids.dtype == bool else ids.astype(np.uint16)


class Part:
    """pieces — [(тканина, тримач)]; budget — трикутники за рівнями; hides — шкіра, якої не видно.

    space="head" — скроєно на голову в її власному просторі; tail — суглоби хвоста від таза до кінчика;
    wings — (промені, точки): як складається ліве крило й за яку його кістку тримається кожна точка;
    more — додаткові відомості для гри (очі, стиснене волосся);
    held — точки → біти рівнів, на яких спрощення лишає вершину;
    steed — суглоби задньої ноги коня, далі вузли його хвоста;
    limbs — плече, лікоть і зап'ясток лівої руки другої пари;
    own — (трикутники шкіри, решта — для own_level.compose_level): рівень для телефону окремо від ланцюжка;
    paint — (точки, номери речей) → маска хутра чи рогу: 0 світле, .5 обраний колір, 1 темне.
    """

    def __init__(self, slot, pieces, hides, budget, cape=None, space=None, tail=None, wings=None, more={}, held=None, paint=None, own=None, steed=None, limbs=None):
        self.wings, self.steed, self.limbs = wings, steed, limbs
        self.slot, self.pieces, self.hides, self.budget, self.cape, self.space, self.tail, self.more = slot, pieces, list_vertices(hides), budget, cape, space, tail, more
        self.held, self.paint, self.own = held, paint, own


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


class Wings:
    """Кістка на промінь крила, усі тримаються за груди. rays: корінь розкритого, корінь складеного, поворот між ними; праве — дзеркало."""

    def __init__(self, rays, places, body):
        self.body, self.rays, self.places, self.chains, self.links = body, rays, places, 2, len(rays)

    def list_bones(self):
        parent, bones = self.body.bone("spine_03"), []
        for side, mirror in (("l", 1), ("r", -1)):
            for at, ray in enumerate(self.rays):
                (opened, folded, turn), flip = np.split(ray, [3, 6]), np.array([mirror, 1, 1])
                bones.append({"name": f"wing_{side}_{at}", "parent": parent, "head": (opened * flip).round(5).tolist(), "tail": (folded * flip).round(5).tolist(), "folded": (turn * [1, mirror, mirror, 1]).round(5).tolist()})
        return bones

    def weigh(self, spots):
        """Точка стоїть між двома променями; places — x, y, z, номер променя з часткою (праві після лівих)."""
        place = self.places[cKDTree(self.places[:, :3]).query(spots)[1], 3]
        weights, rows, low = np.zeros((len(spots), len(self.body.names) + 2 * self.links)), np.arange(len(spots)), np.floor(place).astype(int)
        first = len(self.body.names)
        np.add.at(weights, (rows, first + low), 1 - (place - low))
        np.add.at(weights, (rows, first + np.minimum(low + 1, 2 * self.links - 1)), place - low)
        return weights


class Limbs:
    """Друга пара рук: плече тримається за груди, передпліччя з кистю — за плече; праві кістки після лівих."""

    def __init__(self, nodes, body):
        self.body, self.nodes, self.chains, self.links = body, np.asarray(nodes), 2, 2

    def list_bones(self):
        first, bones = len(self.body.names), []
        for at, (side, mirror) in enumerate((("l", 1), ("r", -1))):
            joints = (self.nodes * [mirror, 1, 1]).round(5).tolist()
            bones += [{"name": f"limb_upper_{side}", "parent": self.body.bone("spine_02"), "head": joints[0], "tail": joints[1]}, {"name": f"limb_fore_{side}", "parent": first + at * 2, "head": joints[1], "tail": joints[2]}]
        return bones

    def weigh(self, spots):
        from bind_parts import smooth

        weights, first, rows = np.zeros((len(spots), len(self.body.names) + 4)), len(self.body.names), np.arange(len(spots))
        spot, (upper, elbow, wrist) = spots * np.stack([np.sign(spots[:, 0]), *[np.ones(len(spots))] * 2], 1), self.nodes
        bend = (elbow - upper) / np.linalg.norm(elbow - upper) + (wrist - elbow) / np.linalg.norm(wrist - elbow)
        fore, side = smooth(-0.014, 0.014, (spot - elbow) @ (bend / np.linalg.norm(bend))), first + 2 * (spots[:, 0] < 0)
        weights[rows, side], weights[rows, side + 1] = 1 - fore, fore
        return weights


class Steed:
    """Круп із хвостом і задні ноги: тулуб тримається за таз, решта — за тулуб; steed-gait.ts знає цей порядок."""

    def __init__(self, nodes, body):
        self.body, self.leg, self.nodes, self.chains, self.links = body, np.asarray(nodes[:4]), np.asarray(nodes[4:]), 1, 10

    def list_bones(self):
        start, pelvis = len(self.body.names), self.body.bone("pelvis")
        place = lambda name, parent, head, tail: {"name": name, "parent": parent, "head": np.round(head, 5).tolist(), "tail": np.round(tail, 5).tolist()}
        bones = [place("barrel", pelvis, [0, 0.991, 0.007], self.nodes[0])]
        for side, mirror, first in (("l", 1, 1), ("r", -1, 4)):
            joints = self.leg * [mirror, 1, 1]
            bones += [place(f"hind_{part}_{side}", start + (first + at - 1 if at else 0), joints[at], joints[at + 1]) for at, part in enumerate(("thigh", "shin", "hoof"))]
        return bones + [place(f"tail_{at}", start + (6 + at if at else 0), self.nodes[at], self.nodes[at + 1]) for at in range(3)]

    def weigh(self, spots):
        from bind_parts import smooth

        weights, first, (x, y, z) = np.zeros((len(spots), len(self.body.names) + self.links)), len(self.body.names), spots.T
        def share(part, columns, steps):
            """Уздовж ноги: steps — (висота, де кістка починається, і де вже тримає сама)."""
            left = part
            for column, (high, low) in reversed(list(zip(columns, steps))):
                mine = left * smooth(high, low, y)
                weights[:, column] += mine
                left = left - mine
            return left
        rest = np.ones(len(spots))
        human = smooth(0.90, 1.00, y) * smooth(-0.24, -0.10, z)
        weights[:, :first] += self.body.spread(spots) * human[:, None]
        rest -= human
        tail = smooth(-0.790, -0.825, z) * smooth(0.98, 0.93, y)
        along = np.interp(y, self.nodes[::-1, 1], [3, 2, 1, 0]) - 0.5
        for at in range(3):
            weights[:, first + 7 + at] += rest * tail * np.clip(1 - np.abs(along.clip(0, 2) - at), 0, 1)
        rest = rest * (1 - tail)
        for side, sign, start in (("l", 1, 1), ("r", -1, 4)):
            own = smooth(-0.02, 0.02, x * sign) * rest
            low = smooth(0.56, 0.44, y)
            inner = low + (1 - low) * smooth(0.0, 0.085, x * sign)
            front, hind = own * inner * (low * smooth(-0.26, -0.14, z) + (1 - low) * smooth(-0.20, -0.03, z)), own * smooth(-0.42, -0.56, z)
            legs = [self.body.bone(f"{part}_{side}") for part in ("thigh", "calf", "foot")]
            left = share(front, legs, [(0.82, 0.58), (0.56, 0.47), (0.10, 0.06)])
            left = left + share(hind, [first + start + at for at in range(3)], [(0.90, 0.60), (0.39, 0.29), (0.10, 0.06)])
            weights[:, first] += left + own - front - hind
        return weights


def find_chain(extra, body):
    """Власні кістки деталі, якщо вони в неї є."""
    import bind_parts as old

    if "limbs" in extra.files:
        return Limbs(extra["limbs"], body)
    if "steed" in extra.files:
        return Steed(extra["steed"], body)
    if "cape" in extra.files:
        return old.Cape(extra["cape"], body)
    if "wings" in extra.files:
        return Wings(extra["rays"], extra["wings"], body)
    return Tail(extra["tail"], body) if "tail" in extra.files else None


def save_baked(name, part, arrays):
    for key, kind in {"spots": "<f4", "normals": "<f4", "uvs": "<f4", "kinds": "u1", "shades": "u1", "index": "<u4", "parts": "<u2"}.items():
        np.asarray(arrays[key]).astype(kind).tofile(CUT / f"wear-{name}-{key}.bin")
    facts = {"slot": part.slot, "budget": part.budget, "kept": [number for number, (cloth, _) in enumerate(part.pieces) if cloth is not None and cloth.facts.get("kept")], "holds": [hold for _, hold in part.pieces], "painted": bool(part.paint), "near": [number for number, (cloth, _) in enumerate(part.pieces) if getattr(cloth, "near", False)], "own": part.own and part.own[0], "more": {**part.more, **({"space": part.space} if part.space else {})}}
    (CUT / f"wear-{name}.json").write_text(json.dumps(facts))
    np.savez(CUT / f"wear-{name}.npz", hides=part.hides, **({"cape": part.cape} if part.cape is not None else {}), **({"tail": part.tail} if part.tail is not None else {}), **({"steed": part.steed} if part.steed is not None else {}), **({"limbs": part.limbs} if part.limbs is not None else {}), **(dict(zip(("rays", "wings"), part.wings)) if part.wings else {}))


def find_faded(spots, normals, kinds):
    """Сукно вигоряє на плечах і стирається при подолі; гра малює це тим самим каналом, що й потертий край."""
    from bind_parts import smooth

    height, up = spots[:, 1], normals[:, 1]
    return np.isin(kinds, CLOTHS) * (0.55 * smooth(0.2, 0.8, up) * smooth(1.25, 1.42, height) + 0.5 * smooth(0.42, 0.06, height))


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
        V, N, U, F, K, P, least, most, at = [], [], [], [], [], [], [], [], 0
        for number, (cloth, _) in enumerate(part.pieces):
            v, n, u, f, _k = fix_uv(cloth)
            kinds = np.zeros(len(v))
            kinds[f.reshape(-1)] = np.repeat(cloth.k, 3)
            V.append(v), N.append(n), U.append(u), F.append(f + at), K.append(kinds), P.append(np.full(len(v), number)), least.append(np.full(len(v), cloth.least(v) if callable(getattr(cloth, "least", 0)) else getattr(cloth, "least", 0))), most.append(np.full(len(v), getattr(cloth, "most", 1)))
            at += len(v)
        V, N, U, F, K, P = [np.concatenate(x) for x in (V, N, U, F, K, P)]
        under, under_faces = head if part.space else (skin, faces)
        # Вишивка й палітурка (flat) не кидають тіні: на рідких точках під ними вона розпливалася брудною плямою.
        casting = F[np.array([not cloth.facts.get("flat") for cloth, _ in part.pieces])[P[F[:, 0]].astype(int)]]
        # Ступня звіра стоїть замість людської: тінь прихованої шкіри плямила б її.
        if part.slot == "feet" and part.paint:
            under_faces = under_faces[~np.isin(under_faces, part.hides).all(1)]
        # Голова з власними очима стоїть замість людської, а не поверх неї.
        walls = (V, casting) if part.more.get("eyes") else (np.concatenate([V, under]), np.concatenate([casting, under_faces + len(V)]))
        dark = np.minimum(np.maximum(shade(V, N, *walls), np.concatenate(least)), np.concatenate(most))
        faded = 0 if part.space else find_faded(V, N, K)
        shades = np.stack([dark * 255, np.clip(wear(V, N, F) + faded, -1, 1) * 127.5 + 127.5], 1).round()
        if part.paint:
            shades[:, 1] = (part.paint(V, P.astype(int)).clip(0, 1) * 255).round()
        if part.held:
            part.held(V).astype("u1").tofile(CUT / f"wear-{name}-held.bin")
        if part.own:
            from own_level import compose_level

            marks, built = compose_level(V, N, P.astype(int), part.held(V), *part.own[1:])
            marks.tofile(CUT / f"wear-{name}-own.bin"), built.astype("<u4").tofile(CUT / f"wear-{name}-built.bin")
        save_baked(name, part, {"spots": V, "normals": N, "uvs": U, "kinds": K, "shades": shades, "index": F, "parts": P})
        print(name, len(V), "вершин", len(F), "трикутників", flush=True)


def weigh(hold, spots, body, cape):
    """Тримач — рядок або [рядок, кістки…]: body, only, bone, belt, skirt, cape, loose; [seat, x, y, z] — тверда річ, що сидить на сукні в цій точці."""
    from bind_parts import even_out, limit_bones, smooth

    kind, *bones = [hold] if isinstance(hold, str) else hold
    weights = np.zeros((len(spots), len(body.names) + (cape.chains * cape.links if cape else 0)), np.float32)
    own = weights[:, : len(body.names)]
    if kind in ("tail", "wings", "steed", "limbs"):
        return cape.weigh(spots)
    if kind == "cape":
        return even_out(cape.weigh(spots), spots)
    if kind == "seat":
        own[:] = body.spread(np.array([bones], float), 60, 0.07)
        return weights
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
    from cover import FACTS as COVER_FACTS, find_cover, find_normals
    from loose_tufts import drop_loose

    body = old.Body()
    faces = old.read("body-faces", "<u4", 3)
    normals = find_normals(body.spots, faces[faces.max(1) < body.count])
    for facts_file in sorted(CUT.glob("wear-*.json")):
        name = facts_file.stem[5:]
        if wanted and name not in wanted:
            continue
        facts, extra = json.loads(facts_file.read_text()), np.load(CUT / f"wear-{name}.npz")
        cape = find_chain(extra, body)
        read = lambda key, kind, width=1: np.fromfile(CUT / f"wear-{name}-{key}.bin", kind).reshape(-1, width)
        spots, parts, holds = read("spots", "<f4", 3).astype(float), read("parts", "<u2")[:, 0], facts["holds"]
        weights = np.zeros((len(spots), len(body.names) + (cape.chains * cape.links if cape else 0)), np.float32)
        for hold in {json.dumps(hold) for hold in holds}:
            mine = np.array([json.dumps(one) == hold for one in holds])[parts]
            weights[mine] = weigh(json.loads(hold), spots[mine], body, cape)
        old.stiffen_small_parts(weights, spots, parts, len(holds))
        step = max(old.OFFSET_STEP, float(np.abs(spots).max()) / 32000)
        cover = None if facts.get("more", {}).get("space") or facts["slot"] not in COVERING else find_cover(spots, read("index", "<u4", 3), weights[:, len(body.names) :].sum(1), body.spots, normals)
        sizes = []
        for level in range(LEVELS):
            keep, index = read(f"lod{level}-keep", "<u4")[:, 0], read(f"lod{level}-index", "<u4")[:, 0]
            if facts.get("more", {}).get("eyes"):
                keep, index, loose = drop_loose(keep, index, spots, read("kinds", "u1")[:, 0], parts)
                print(name, level, "відірваних пасом прибрано:", loose, "трикутників", flush=True)
            look_facts, look = old.pack_look(f"wear-{name}", keep)
            more = {"extras": cape.list_bones(), "links": cape.links} if cape else {}
            made = write_pack(out / f"{name}-{level}.bin", {"slot": facts["slot"], "offsetStep": step, **facts.get("more", {}), **more, **look_facts, **({} if cover is None else {"cover": COVER_FACTS})}, {
                "rests": Steps(quantize(spots[keep], step), 3), **old.pick_strongest(weights[keep]), **look, "index": index.astype(np.uint16 if len(keep) < 65536 else np.uint32), "hides": Steps(extra["hides"]),
                **({} if cover is None else {"cover": cover}),
            })
            sizes.append(round(made["bytes"] / 1024))
        print(name, sizes, "КіБ", flush=True)


if __name__ == "__main__":
    task, target, *names = sys.argv[1:]
    if task == "bake":
        bake(target, names)
    else:
        bind(Path(target), names)
