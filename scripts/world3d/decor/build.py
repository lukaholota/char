"""Збирає декор у пакети public/world3d/decor/<набір>.bin (рівні 1 і 2), <набір>-near.bin (рівень 0) і manifest.json.
Blender -b --factory-startup --python build.py -- [набір …] [--home=structures] [--only=модель,…]
--home — сусідня тека з власними наборами (її sets.py) і своєю текою в public; --only лише перевіряє моделі й нічого не пише."""
import hashlib
import importlib
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
WORDS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
HOME = HERE.parent / next((word[7:] for word in WORDS if word.startswith("--home=")), HERE.name)
sys.path[:0] = [str(HOME), str(HERE), str(HERE.parent / "figures")]
from binary_pack import Steps, quantize, write_level_packs  # noqa: E402
from kit import Kit  # noqa: E402
from sets import SETS  # noqa: E402

OUT = HERE.parents[2] / "public/world3d" / HOME.name
LEVELS, SPOT_STEP, UV_STEP = 3, 0.0002, 0.001
FINE_GRAIN = 1.6 if HOME == HERE else 1


def pack_level(kit, piece, options):
    points, normals, uvs, tints, facts = kit.finish(piece, options.get("floor", True) and not piece, options.get("backing"))
    rows = np.concatenate([
        quantize(points, SPOT_STEP), np.round(normals * 127).astype(np.int16), quantize(uvs, UV_STEP),
        np.round(np.sqrt(np.clip(tints * 0.25, 0, 1)) * 255).astype(np.int16), facts.astype(np.int16)], axis=1)
    unique, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    place = np.empty(len(order), np.int64)
    place[order] = np.arange(len(order))
    return unique[order], place[index.ravel()]


def build_model(name, make):
    """Тіло предмета й рухомі частини: {частина: рівні}, спільний опис."""
    kits = []
    for level in range(LEVELS):
        kit = Kit(name, level, FINE_GRAIN)
        kits.append((kit, make(kit) or {}))
    finest = kits[0][0]
    pieces = {}
    for piece in ("", *finest.pieces):
        pieces[piece] = [pack_level(kit, piece, options) for kit, options in kits]
        for (kit, _), (rows, _) in zip(kits, pieces[piece]):
            # на грубіших рівнях дрібних матеріалів може не бути, тож номери зводимо до списку найдокладнішого
            rows[:, 11] = [finest.layers.index(kit.layers[at]) for at in rows[:, 11]]
    points = np.array(finest.points)
    facts = {"layers": finest.layers, "dye": finest.dye, "box": [[round(float(value) * 1000) for value in edge] for edge in (points.min(0), points.max(0))],
             "triangles": [len(kit.points) // 3 for kit, _ in kits]}
    return pieces, facts | ({"pieces": finest.pieces} if finest.pieces else {})


def build_set(name, only):
    makes = importlib.import_module(name).MODELS
    arrays, models = {}, {}
    for model, make in makes.items():
        if only and model not in only:
            continue
        pieces, models[model] = build_model(model, make)
        for key, rows, index in ((f"{model}{piece and '.' + piece}{level}", *made) for piece, levels in pieces.items() for level, made in enumerate(levels)):
            arrays |= {f"{key}.spot": Steps(rows[:, :3], 3), f"{key}.normal": rows[:, 3:6].astype(np.int8), f"{key}.uv": Steps(rows[:, 6:8], 2),
                       f"{key}.color": rows[:, 8:11].astype(np.uint8), f"{key}.facts": rows[:, 11:16].astype(np.uint8), f"{key}.index": Steps(index)}
        print(f"{model:14} {models[model]['triangles']} {models[model]['box']} {models[model]['layers']}", flush=True)
    return {"spotStep": SPOT_STEP, "uvStep": UV_STEP, "models": models}, arrays


def write_manifest(built):
    path = OUT / "manifest.json"
    packs = json.loads(path.read_text())["packs"] if path.exists() else {}
    packs |= built
    facts = {"author": "Holota", "licence": "власна робота", "status": "prototype", "packs": {name: packs[name] for name in SETS if name in packs}}
    path.write_text(json.dumps(facts, ensure_ascii=False, indent=1) + "\n")


def main():
    only = {model for word in WORDS if word.startswith("--only=") for model in word[7:].split(",")}
    built = {}
    for name in [word for word in WORDS if not word.startswith("--")] or SETS:
        facts, arrays = build_set(name, only)
        if only:
            continue
        built[name] = {**write_level_packs(OUT, name, facts, arrays), "source": hashlib.sha256(b"".join(path.read_bytes() for path in (HOME / f"{name}.py", *(HERE / f"{part}.py" for part in ("kit", "bodies", "shading", "thin", "parts"))))).hexdigest(),
                       "models": {model: {"box": made["box"], "triangles": made["triangles"]} for model, made in facts["models"].items()}}
    if built:
        write_manifest(built)


if __name__ == "__main__":
    main()
