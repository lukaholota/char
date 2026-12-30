"""Голова нового виду на нашій сітці: перевірка, пакети рівнів 0–3, карти, міміка й запис у переліку основ.

    python adopt_head.py <public/world3d/figures> heads/orc.json

Опис (шляхи — від теки опису або абсолютні):
    {"head": "orc", "name": "Орк", "species": {"halfOrc": 0.85}, "people": {"man": "tusker", "woman": "tusker"},
     "faces": {"tusker": {"name": "Іклань", "mesh": "orc.npz"}}, "credits": "orc.credits.json",
     "maps": {"normal": "orc-normal.png"}, "shares": {"old": 0.2}, "limits": {"jaw_wide": 0.5}}
mesh: v — 57487×3 у порядку head2.npz, eye — два ока [x, y, z, радіус] у тих самих осях; шия — як у head2.npz.
credits — автори скульптур, "orc.credits.json" від обгортання: без них чужої форми не приймаємо, бо CC-BY вимагає імені.
maps, shares, limits — необов'язкові: карти, яких нема в описі, печуться з форми чоловічого обличчя.
Нова людина: {"head": "human", "faces": {"human": {"mesh": "human.npz"}, "woman": {"mesh": "woman.npz"}}, "credits": "human.credits.json"}. Чоловік і жінка стають формами
"human" і "woman" у human-morphs поверх спільної сітки, тож усі людські обличчя, повзунки, волосся й шоломи йдуть за ними, а жінки інших видів беруть частку їхньої різниці.
Карти — з чоловіка; межі повзунків — у HUMAN_LIMITS (head-bases.ts) руками.
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

from bind_parts import MAPS, REST_STEP, save_map
from binary_pack import read_pack
from form import measure
from head_morphs import collect_expressions, collect_shapes, save
from lab_write import LAB, load, tris
from sculpt import SLIDERS, ease, find_ears, find_eyes
from wear_expressions import wear_expressions

LIST = Path(__file__).resolve().parents[4] / "src/rules/world3d/heroes/head-bases.json"
LICENSES = {"by": "CC-BY-4.0", "cc0": "CC0-1.0"}
OWN_MAPS = ("normal", "form")
FAR = 0.06
LID = 0.0009
# далі від людської шиї голова розходиться з коміром тіла
NECK = 0.0005
# готові людські обличчя з повзунком на повну складають до 157 із 114 тисяч трикутників і на кадрі чисті
FOLDS = 1.5e-3


def turn_up(spots):
    return np.stack([spots[..., 0] - 1.46263, spots[..., 2], -spots[..., 1]], -1)


def read_mesh(path, plain):
    file = np.load(path); v, eyes = file["v"].astype(float), np.asarray(file["eye"], float)
    if v.shape != plain.shape or not np.isfinite(v).all(): sys.exit(f"{path}: сітка {v.shape}, потрібна {plain.shape} без NaN")
    if eyes.shape != (2, 4) or not np.isfinite(eyes).all(): sys.exit(f"{path}: eye {eyes.shape}, потрібно (2, 4): центр і радіус кожного ока")
    if np.abs(turn_up(v) - plain).mean() < np.abs(v - plain).mean(): v, eyes = turn_up(v), np.concatenate([turn_up(eyes[:, :3]), eyes[:, 3:]], 1)
    if np.linalg.norm(v - plain, axis=1).max() > FAR: sys.exit(f"{path}: точки зсунуто далі за {FAR}: інший порядок чи осі")
    human = np.array([[*eye["center"], eye["radius"]] for eye in find_eyes()])
    return v, eyes if eyes[0, 0] * human[0, 0] > 0 else eyes[::-1], human


def find_used(path, plain):
    """Порядок точок беремо із самої спільної сітки: нарізка в робочій теці могла бути вже інша."""
    facts, unpack = read_pack(path); rests = unpack("rests").reshape(-1, 3)
    if facts["restStep"] != REST_STEP: sys.exit(f"{path}: крок {facts['restStep']}, а не {REST_STEP}")
    near = cKDTree(plain).query_ball_point(rests * REST_STEP, REST_STEP * 0.9)
    used, last = [], -1
    for spots in near:
        last = min((at for at in spots if at > last), default=None)
        if last is None: sys.exit(f"{path}: точка {len(used)} не з цієї голови — спершу перезберіть крок head")
        used.append(last)
    return np.array(used)


def find_hold(spots):
    """Скільки точки веде голова: нижню шию й трапецію веде тіло."""
    behind = ease(0.05, -0.01, spots[:, 2])
    return ease(0.615 + 0.025 * behind, 0.655 + 0.055 * behind, spots[:, 1])


def seat_neck(path, v, raw, plain):
    """Нижня шия стає шиєю спільної сітки, хоч голову ліплено від сирої head2, хоч від уже згладженої."""
    hold = find_hold(raw); below = hold == 0
    miss, start = min(((np.linalg.norm(v - base, axis=1)[below].max(), base) for base in (raw, plain)), key=lambda pair: pair[0])
    if miss > NECK: sys.exit(f"{path}: нижня шия відходить від head2 на {miss * 1050:.1f} мм; нижче y .615 спереду й .64 ззаду різниця має сходити до нуля")
    return v + (plain - start) * (1 - hold)[:, None]


def bake_maps(v, eyes, plain, quads, relief=None):
    """Рельєф і затінення саме цієї форми, тим самим малярем, що й людські."""
    shape = measure(v, quads, [{"center": eye[:3], "radius": eye[3]} for eye in eyes], find_ears(plain))
    with tempfile.TemporaryDirectory() as folder:
        lab = Path(folder)
        for name in ("head2.npz", "raster-1024.npz", "skin-taken-1024.npz", "head-faces.npz", "head-eyes.json"): (lab / name).symlink_to(LAB / name)
        if relief: (lab / "relief-1024.npz").symlink_to(relief)
        np.savez(lab / "head.npz", **shape)
        subprocess.run([sys.executable, Path(__file__).with_name("paint_head.py"), "1024"], env={**os.environ, "HERO_LAB": folder}, check=True)
        return {name: Image.open(lab / f"lab-{name}.webp").convert("RGB") for name in OWN_MAPS}


def clear_lids(v, plain, eyes, human):
    """Повіки огинають нове око так само щільно, як людські — своє."""
    v = v.copy(); pushed = 0
    for eye, was in zip(eyes, human):
        far = np.linalg.norm(plain - was[:3], axis=1); near = np.flatnonzero(far < was[3] + 0.004)
        away = v[near] - eye[:3]; reach = np.linalg.norm(away, axis=1); need = np.minimum(far[near] * eye[3] / was[3], eye[3] + LID)
        low = reach < need; pushed += int(low.sum())
        v[near[low]] = eye[:3] + away[low] * (need[low] / np.maximum(reach[low], 1e-9))[:, None]
    return v, pushed


def fold_share(v, plain, faces):
    """Частка трикутників, що вивернулись проти людської голови: складки повік і губ — перше місце, де вони з'являються."""
    normals = [np.cross(spots[faces[:, 1]] - spots[faces[:, 0]], spots[faces[:, 2]] - spots[faces[:, 0]]) for spots in (plain, v)]
    return float((np.einsum("fi,fi->f", *normals) < 0).mean())


def find_limits(faces_v, plain, made, faces):
    """Повзунок доходить доти, доки на жодному з облич шкіра не складається."""
    limits = {}
    for name in [*SLIDERS, *(name for name in made if not name.startswith("face-") and name not in (*SLIDERS, "female", "old", "ancient", "fat", *SPECIES))]:
        for share in np.arange(1, 0.35, -0.05):
            if all(fold_share(v + made[name][0] * share, plain, faces) <= fold_share(v, plain, faces) + FOLDS for v in faces_v): break
        if share < 1: limits[name] = round(float(share), 2)
    return limits


SPECIES = ("dwarf", "gnome", "halfling", "orc", "tiefling")


def make_moods(head, v, eyes, plain, human, triangles):
    moods = collect_expressions(head); worn = wear_expressions({name: moves for name, (moves, _) in moods.items()}, plain, v, eyes, human, triangles)
    return {name: (worn[name], same) for name, (_, same) in moods.items()}


def reach_eye(v, plain, eyes, human):
    """На скільки міліметрів око найглибше виходить крізь повіки, що мали б його огинати."""
    deep = [(eye[3] - np.linalg.norm(v[(far := np.linalg.norm(plain - was[:3], axis=1)) < was[3] + 0.004] - eye[:3], axis=1)).max() for eye, was in zip(eyes, human)]
    return max(0.0, max(deep)) * 1050


def compare_faces(v, eyes, plain, made, human, triangles):
    """Готові обличчя й форми видів — різниці, тож лягають поверх нової людини сумою. Тут видно, де сума гірша за колишню."""
    faces = {"plain": plain * 0, **{name: made[name][0] for name in made if name.startswith("face-") or name in SPECIES}}
    for name, moves in faces.items():
        own = np.array(made[name][1]) if name in made else human * 0
        was, now = plain + moves, v + moves
        folds = [fold_share(spots, plain, triangles) for spots in (was, now)]; bulge = [reach_eye(was, plain, human + own, human), reach_eye(now, plain, eyes + own, human)]
        print(f"  {name}: вивернутих {folds[0] * 100:.3f} → {folds[1] * 100:.3f}%, око крізь повіку {bulge[0]:.2f} → {bulge[1]:.2f} мм{'  ДИВИТИСЬ' if folds[1] > folds[0] + FOLDS or bulge[1] > bulge[0] + 0.5 else ''}")
    return [v + moves for name, moves in faces.items() if name not in SPECIES]


def read_credits(path):
    """Лише взяті скульптури: у спільної сітки sha256 нема, її ліцензія вже в маніфесті."""
    taken = [work for work in json.loads(path.read_text()) if "sha256" in work]
    for work in taken:
        if work["license"] not in LICENSES: sys.exit(f"{work['name']}: ліцензія «{work['license']}» не дозволена")
    return [{"author": work["author"], "license": LICENSES[work["license"]], "source": work["url"], "title": work["name"], "date": work["taken"], "sha256": work["sha256"]} for work in taken]


def credit_authors(path, credits):
    manifest = json.loads(path.read_text()); known = {source["source"] for source in manifest["sources"]}
    manifest["sources"] += [credit for credit in credits if credit["source"] not in known]
    path.write_text(json.dumps(manifest, indent=1, ensure_ascii=False) + "\n")


def adopt(out, spec_path):
    spec = json.loads(spec_path.read_text()); head = spec["head"]; folder = out / "head"; is_human = head == "human"
    if not head.isalpha(): sys.exit(f"«{head}» — не назва голови")
    main = "human" if is_human else spec["people"]["man"]
    missing = ({"human", "woman"} if is_human else {*spec["people"].values()}) - {*spec["faces"]}
    if missing: sys.exit(f"немає облич {missing}")
    credits = read_credits(spec_path.parent / spec["credits"])
    maps = {name: Image.open(spec_path.parent / file).convert("RGB") for name, file in spec.get("maps", {}).items()}
    for name, painted in maps.items():
        if name not in OWN_MAPS or painted.size != (1024, 1024): sys.exit(f"{name}: потрібна карта {OWN_MAPS} 1024×1024")
    plain, made = collect_shapes(); raw, quads, _ = load("head2"); triangles = tris(quads)
    shapes, meshes = {}, []
    for key, face in spec["faces"].items():
        v, eyes, human = read_mesh(spec_path.parent / face["mesh"], plain)
        v, pushed = clear_lids(seat_neck(face["mesh"], v, raw, plain), plain, eyes, human)
        shapes[key] = v - plain, (eyes - human).round(6).tolist(); meshes.append(v)
        print(f"{key}: зсув до {np.linalg.norm(v - plain, axis=1).max() * 1050:.1f} мм, повік виштовхнуто {pushed}, вивернутих {fold_share(v, plain, triangles) * 100:.3f}%")
    v, eyes = plain + shapes[main][0], human + np.array(shapes[main][1])
    moods = make_moods(head, v, eyes, plain, human, triangles)
    if len(maps) < len(OWN_MAPS): maps = {**bake_maps(v, eyes, plain, quads, spec.get("relief") and (spec_path.parent / spec["relief"]).resolve()), **maps}
    if is_human:
        meshes = []
        for key, (moves, turned) in shapes.items(): print(f" {key}:"); meshes += compare_faces(plain + moves, human + np.array(turned), plain, made, human, triangles)
        # у скульптурі вуха вже круглі, а гра додає ears_round сама; гостровухим видам його й не треба
        shapes = {key: (moves - made["ears_round"][0], turned) for key, (moves, turned) in shapes.items()}
    levels = [find_used(folder / f"human-{level}.bin", plain) for level in range(4)]
    if not is_human:
        for old in folder.glob(f"{head}-*"): old.unlink()
    for level, used in enumerate(levels):
        if is_human: save(folder / f"human-morphs-{level}.bin", {**{name: shape for name, shape in made.items() if not name.startswith("face-")}, **shapes}, used)
        else:
            for key, shape in shapes.items(): save(folder / f"{head}-face-{key}-{level}.bin", {f"face-{key}": shape}, used)
        if level < 2: save(folder / f"{head}-expressions-{level}.bin", moods, used)
    for name, painted in maps.items():
        for made_map in save_map(folder, f"{head}-{name}", painted, MAPS[name]): print(made_map["file"], round(made_map["bytes"] / 1024), "KiB")
    limits = {**find_limits(meshes, plain, made, triangles), **spec.get("limits", {})}
    print("межі повзунків:", limits)
    credit_authors(out / "manifest.json", credits)
    if is_human: return
    known = json.loads(LIST.read_text())
    known[head] = {"name": spec["name"], "species": spec["species"], "faces": {key: face["name"] for key, face in spec["faces"].items()}, "people": spec["people"], "maps": list(OWN_MAPS), "hasExpressions": True, "shares": spec.get("shares", {}), "limits": limits}
    LIST.write_text(json.dumps(known, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    adopt(Path(sys.argv[1]), Path(sys.argv[2]).resolve())
