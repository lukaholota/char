"""Ріже запечений костюм барда на частини гардероба: дублет, штани, чоботи, наручі, плащ."""
import json
import sys
import numpy as np
from wear import CUT, Part, save_baked
from tailor import Dummy

SPINE, SHOULDERS = ["spine_03", "spine_02", "neck_01"], ["spine_03", "neck_01", "clavicle_l", "clavicle_r"]


def find_home(name):
    group, number = name.split(":")[0], int(name.split(":")[1]) if ":" in name else 0
    if group == "hems":
        if 66 <= number < 78: return "bard-cloak", "cape"
        return "bard-doublet", "skirt" if number < 54 else "loose" if number < 66 else ["only", "spine_03", "spine_02"]
    return {
        "leg_l": ("bard-trousers", "body"), "leg_r": ("bard-trousers", "body"), "boots": ("bard-boots", "body"), "bracers": ("bard-bracers", "body"),
        "cowl": ("bard-cloak", ["loose", *SHOULDERS]), "brooches": ("bard-cloak", ["only", "spine_03", "spine_02", "clavicle_l", "clavicle_r"]),
        "belts": ("bard-doublet", "belt"), "collar": ("bard-doublet", ["loose", *SHOULDERS]), "shirt": ("bard-doublet", ["only", *SPINE]), "yoke": ("bard-doublet", "body"),
    }.get(group, ("bard-doublet", "body"))


body = Dummy()
hand, arm, leg = [sum(body.w[:, [at for at, name in enumerate(body.names) if name.startswith(roots)]].T) for roots in (("hand", "index", "middle", "ring", "pinky", "thumb"), ("lowerarm",), ("thigh", "calf", "foot", "ball"))]
y = body.v[:, 1]
HIDES = {"bard-doublet": (hand < 0.5) & (y > 0.93) & (leg < 0.7) & ~body.find_below_sleeve(), "bard-trousers": (y > 0.40) & (y < 1.02) & (hand + arm < 0.1), "bard-boots": (y < 0.4), "bard-bracers": (arm > 0.4) & (hand < 0.5), "bard-cloak": np.zeros(len(y), bool)}
SLOTS = {"bard-doublet": "torso", "bard-trousers": "legs", "bard-boots": "feet", "bard-bracers": "arms", "bard-cloak": "cloak"}
BUDGETS = {"bard-doublet": [170000, 17000, 5500, 1240], "bard-trousers": [44000, 3600, 900, 260], "bard-boots": [50000, 4200, 1300, 360], "bard-bracers": [24000, 2600, 800, 200], "bard-cloak": [60000, 7000, 2200, 700]}

names = json.loads((CUT / "suit-parts.json").read_text())
read = lambda key, kind, width=1: np.fromfile(CUT / f"suit-{key}.bin", kind).reshape(-1, width)
whole = {"spots": read("spots", "<f4", 3), "normals": read("normals", "<f4", 3), "uvs": read("uvs", "<f4", 2), "kinds": read("kinds", "u1")[:, 0], "shades": read("shades", "u1", 2), "parts": read("parts", "<u2")[:, 0]}
index = read("index", "<u4", 3)
# Під чоботами запеклася темрява; коли чобіт немає, вона лягла б чорною смугою на низ штанів.
in_boots = np.isin(whole["parts"], [at for at, name in enumerate(names) if name.startswith("leg_")]) & (whole["spots"][:, 1] < 0.53)
whole["shades"][in_boots, 0] = np.maximum(whole["shades"][in_boots, 0], 230)
homes = [find_home(name) for name in names]
for home in sys.argv[1:] or HIDES:
    mine = [at for at, (own, _) in enumerate(homes) if own == home]
    kept = np.isin(whole["parts"], mine)
    renumber = np.cumsum(kept) - 1
    arrays = {key: values[kept] for key, values in whole.items()}
    arrays["parts"] = np.searchsorted(mine, arrays["parts"])
    if home == "bard-trousers":
        # Тінь від високих чобіт барда чорнила б коліно під кожним нижчим взуттям.
        below = arrays["spots"][:, 1] < 0.62
        arrays["shades"][below, 0] = np.maximum(arrays["shades"][below, 0], 175)
    arrays["index"] = renumber[index[kept[index[:, 0]]]]
    cape = whole["spots"][whole["parts"] == names.index("hems:66")].reshape(300, 300, 3) if home == "bard-cloak" else None
    save_baked(home, Part(SLOTS[home], [(None, homes[at][1]) for at in mine], HIDES[home], BUDGETS[home], cape), arrays)
    print(home, kept.sum(), len(arrays["index"]))
