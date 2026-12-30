"""Збирає пакети істот: ліплення → деталізації → пасма → `public/world3d/creatures`."""
import importlib
import json
import sys
from pathlib import Path

import numpy as np
import trimesh

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "figures")]
from binary_pack import Steps, quantize, write_pack  # noqa: E402
from fur import Coat, grow_strands, scatter_roots  # noqa: E402
from fur_atlas import paint_atlas  # noqa: E402
from hide import Focus, borrow, drop_unused, find_shade, thin_out  # noqa: E402
from pieces import COAT, EYE, KEEL, SCALE, SHANK, UNDERLYING, simplify  # noqa: E402
from plumage import shape_plumes  # noqa: E402
from rig import keep_kin, keep_strongest, mirror_bones, smooth_over  # noqa: E402

OUT = HERE.parents[2] / "public" / "world3d" / "creatures"
STEP = 0.0001
# Порядок трикутників у пакеті: конструктор бере частину одним відрізком. Комір іде з головою, коли вона сідає на чуже тіло.
SLOTS = ("body", "collar", "head", "tail", "wings")
# Коротшу шерсть малює шейдер шкіри, картки ростуть лише там, де вона міняє силует.
CARD_FROM = 0.034
# top — стеля трикутників рівня: тіло бере те, що лишили картки й окремі шматки.
LODS = [
    {"top": 45000, "body": 17000, "cards": 6000, "parts": 2, "wider": 1.0, "pieces": 0, "firm": 1},
    {"top": 15000, "body": 5600, "cards": 1550, "parts": 2, "wider": 1.85, "pieces": 0, "firm": 0.5},
    {"top": 4000, "body": 2700, "cards": 560, "parts": 1, "wider": 2.9, "pieces": 1, "firm": 0.28},
]


def to_bytes(values, high=255):
    return np.round(np.clip(values, 0, 1) * high).astype(np.uint8)


def find_comb_turn(normals, comb):
    """Кут росту волосини в дотичній площині; ту саму опору бере шейдер шкіри."""
    normals = np.round(np.clip(normals, -1, 1) * 127) / 127
    axis = np.where(np.abs(normals[:, :1]) < 0.9, [[1, 0, 0]], [[0, 1, 0]])
    side = np.cross(normals, axis)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    turn = np.arctan2((np.cross(normals, side) * comb).sum(1), (side * comb).sum(1))
    return np.round((turn / (2 * np.pi) % 1) * 255).astype(np.uint8)


def pack_normals(normals):
    return np.concatenate([np.round(np.clip(normals, -1, 1) * 127), np.zeros((len(normals), 1))], 1).astype(np.int8)


class Beast:
    def __init__(self, module, cell):
        self.module, self.sculpt = module, module.sculpt_body()
        self.rig = mirror_bones(module.BONES)
        self.bones = [name for name, _, _ in self.rig]
        spots, faces = self.sculpt.mesh(cell)
        self.mesh = trimesh.Trimesh(spots, faces, process=False)
        self.normals = self.sculpt.normals(spots)
        self.shares = self.loosen(faces, smooth_over(faces, len(spots), self.share_bones(spots), getattr(module, "SMOOTH_ROUNDS", 14)), cell)
        # Барва й довжина шерсті не мають стрибати на складках, тож читають пригладжені нормалі.
        soft = smooth_over(faces, len(spots), self.normals, int(0.16 / cell))
        self.coat = module.dress(spots, soft / np.linalg.norm(soft, axis=1, keepdims=True), self.shares, self.bones)
        thin, thin_faces = thin_out(spots, faces, 24000, [])
        self.blocker = trimesh.Trimesh(thin, thin_faces, process=False)

        self.slot_shares = self.split_bones()
        # Ліві й праві крила далеко рознесені, а різниця сусідніх вершин мусить уміститися в 16 бітів.
        self.step = STEP * max(1, int(np.ceil(np.ptp(self.gather_spots(), axis=0).max() * module.SCALE / 3.2)))

    def share_bones(self, spots):
        shares = self.sculpt.share_bones(spots, self.bones)
        return keep_kin(shares, self.rig) if getattr(self.module, "KEEPS_KIN", False) else shares

    def loosen(self, faces, shares, cell):
        """Стегно й лопатка ковзають під шкірою: широкий перехід ваги не дає їм випинатися гострим краєм на кожному кроці."""
        loose = [self.bones.index(name) for name in getattr(self.module, "LOOSE", ())]
        if not loose:
            return shares
        soft = smooth_over(faces, len(shares), shares, int((0.045 / cell) ** 2 * 2))
        near = np.clip(soft[:, loose].sum(1) * 1.6 - 0.3, 0, 1)[:, None]
        return shares * (1 - near) + soft * near

    def split_bones(self):
        """Які кістки належать знімній частині: усі нащадки кореня шиї, хвоста чи крила."""
        facts = self.module.FACTS
        roots = {"head": facts["neck"][:1], "tail": facts["tail"][:1], "wings": [wing["bones"][0]["name"] for wing in facts.get("wings", [])]}
        owner = {}
        for name, parent, _ in self.rig:
            owner[name] = next((slot for slot, names in roots.items() if name in names), owner.get(parent, "body"))
        return np.array([[owner[name] == slot for slot in SLOTS] for name in self.bones], float)

    def gather_spots(self):
        plumes = [plume.root + sign * plume.way * plume.long * 1.05 for plume in getattr(self.module, "build_plumes", list)() for sign in (0, 1)]
        return np.array([*self.mesh.vertices, *(piece for part in self.module.build_pieces() for piece in part.spots), *plumes])

    def find_sockets(self):
        """Середина й радіус місця, де голова чи хвіст переходять у тіло."""
        sockets, scale = {}, self.module.SCALE
        for slot in ("head", "tail"):
            share = self.shares @ self.slot_shares[:, SLOTS.index(slot)]
            edge = self.mesh.vertices[np.abs(share - 0.5) < 0.12]
            if len(edge) > 8:
                sockets[slot] = {"at": np.round(edge.mean(0) * scale * [0, 1, 1], 4).tolist(), "girth": round(float(np.linalg.norm(edge - edge.mean(0), axis=1).mean()) * scale, 4)}
        return {**sockets, **getattr(self.module, "SOCKETS", {})}

    def measure_body(self):
        """Зріст для підпису й відстань від осі тулуба до землі, коли істота впала: чотиринога лежить на боці, двонога на спині."""
        spots = self.mesh.vertices
        trunk = self.shares[:, [self.bones.index(name) for name in self.module.FACTS["spine"]]].sum(1) > 0.6
        scale = self.module.SCALE
        toes = next((spot[2] for name, _, spot in self.rig if name == "toes.L"), 0)
        thick = toes - spots[trunk, 2] if self.module.FACTS["family"] == "biped" else np.abs(spots[trunk, 0])
        return {"height": round(float(spots[:, 1].max()) * scale, 3), "side": round(float(np.percentile(thick, 98)) * scale, 3)}

    def read_coat(self, points, spread=1) -> Coat:
        values = {name: borrow(self.mesh.vertices, getattr(self.coat, name), points) for name in ("dye", "bare", "comb", "long", "wide", "lift")}
        from scipy.spatial import cKDTree
        return Coat(**values, strand=self.coat.strand[cKDTree(self.mesh.vertices).query(points)[1]])

    def build_body(self, plan, card_faces):
        focuses = [Focus(*row) for row in self.module.FOCUSES]
        pieces = [simplify(piece, plan["firm"]) for piece in self.module.build_pieces() if piece.detail >= plan["pieces"]]
        room = plan["top"] - card_faces - sum(len(piece.faces) for piece in pieces)
        spots, faces = thin_out(np.array(self.mesh.vertices), self.mesh.faces, min(plan["body"], room), focuses)
        spots, faces = drop_unused(spots, faces)
        normals, coat = self.sculpt.normals(spots), self.read_coat(spots)
        shares = borrow(self.mesh.vertices, self.shares, spots)
        shade = self.open_pits(find_shade(self.blocker, spots, normals), shares)
        under = 1 - 0.35 * np.clip((coat.long - CARD_FROM) / 0.04, 0, 1) * self.module.HAS_CARDS
        hide = self.module.find_matter(spots) if hasattr(self.module, "find_matter") else np.full(len(spots), getattr(self.module, "HIDE", COAT))
        turn = find_comb_turn(normals, coat.comb)
        if hasattr(self.module, "find_station"):
            # Місце вздовж тіла дробиться на два байти: одного замало, край щитків ішов сходинками.
            station = np.clip(self.module.find_station(spots), 0, 0.999) * 255
            is_scaly = np.isin(hide, (SCALE, KEEL, SHANK))
            turn, coat.dye[:, 3] = np.where(is_scaly, station.astype(np.uint8), turn), np.where(is_scaly, station % 1, coat.dye[:, 3])
        rows = [(spots, normals, coat.dye, coat.bare, hide, shade * under, turn, *keep_strongest(shares))]
        face_rows, start = [faces], len(spots)
        for piece in pieces:
            count = len(piece.spots)
            held = borrow(self.mesh.vertices, self.shares, piece.spots) if piece.bone == UNDERLYING else np.zeros((count, len(self.bones)))
            for name, share in ({} if piece.bone == UNDERLYING else piece.shares or {piece.bone: 1}).items():
                held[:, self.bones.index(name)] += share
            eye_way = getattr(self.module, "EYE_WAY", (0.75, 0.12, 0.65)) * np.array([np.sign(piece.spots[0, 0]) or 1, 1, 1])
            kind = 1 if getattr(self.module, "EYE_SLIT", False) else 0 if getattr(self.module, "EYE_BEAD", False) else 0.5
            plain = [*(eye_way * 0.5 + 0.5), kind] if piece.matter == EYE else [0, 0, 0, 0.5]
            dye = np.tile(plain, (count, 1)) if piece.dye is None else piece.dye
            rows.append((piece.spots, piece.normals, dye, np.ones(count), np.full(count, piece.matter), piece.shade, np.zeros(count, np.uint8), *keep_strongest(held)))
            face_rows.append(piece.faces + start)
            start += count
        columns = [np.concatenate(column) for column in zip(*rows)]
        return self.pack_mesh(columns, np.concatenate(face_rows))

    def open_pits(self, shade, shares):
        """Пахви й пах у русі розкриваються, тож темніти до чорного можна лише в роті."""
        return np.maximum(shade, 0.66 * (1 - shares @ self.slot_shares[:, SLOTS.index("head")]))

    def pack_mesh(self, columns, faces):
        faces, owners, matter = split_matters(faces, columns[4])
        spots, normals, dye, bare, _, shade, turn, bones, weights = [column[owners] for column in columns]
        faces, counts = self.sort_slots(faces, bones, weights)
        order, index = order_by_use(faces, len(spots))
        facts = np.stack([to_bytes(shade), to_bytes(bare), matter.astype(np.uint8), turn], 1)
        scale = self.module.SCALE
        return {
            "spot": Steps(quantize(spots[order] * scale, self.step), 3), "normal": pack_normals(normals[order]).ravel(), "dye": to_bytes(dye[order]).ravel(), "facts": facts[order].ravel(),
            "bones": bones[order].ravel(), "weights": weights[order].ravel(), "index": Steps(index, 1),
        }, counts

    def sort_slots(self, faces, bones, weights):
        """Трикутник належить частині, чиї кістки тримають його найміцніше; комір — ті трикутники тіла, які шия вже тягне."""
        shares = (self.slot_shares[bones] * weights[..., None]).sum(1)[faces].sum(1)
        slots = shares.argmax(1)
        slots[(slots == 0) & (shares[:, 2] > 0.12 * shares.sum(1))] = 1
        order = np.argsort(slots, kind="stable")
        return faces[order], np.bincount(slots, minlength=len(SLOTS)).tolist()

    def build_cards(self, plan, seed):
        coat = self.coat
        size = np.maximum(coat.long * coat.wide, 1e-6)
        density = size ** -0.72 * (coat.bare < 0.35) * np.clip((coat.long - CARD_FROM) / 0.018, 0, 1)
        roots, faces, share = scatter_roots(self.mesh, plan["cards"], density[self.mesh.faces].mean(1), seed)
        normals, found = self.sculpt.normals(roots), self.read_coat(roots)
        spots, quads, skins, uvs, owner = grow_strands(self.sculpt, roots, normals, found, plan["parts"], seed, plan["wider"])
        shares = borrow(self.mesh.vertices, self.shares, roots)
        shade = self.open_pits(find_shade(self.blocker, roots, normals), shares)
        bones, weights = keep_strongest(shares)
        rng = np.random.default_rng(seed + 5)
        spark = rng.random(len(roots))
        strand = np.where(found.strand == 0, rng.choice([0, 0, 1], len(roots)), found.strand)
        look = np.stack([to_bytes(uvs[:, 0]), to_bytes(uvs[:, 1]), strand[owner].astype(np.uint8), to_bytes(spark[owner])], 1)
        facts = np.stack([to_bytes(shade), np.zeros(len(roots), np.uint8), np.zeros(len(roots), np.uint8), to_bytes(np.clip(found.long * 4, 0, 1))], 1)[owner]
        rows = [(spots, skins, found.dye[owner], facts, look, bones[owner], weights[owner])]
        if hasattr(self.module, "build_plumes"):
            quads = np.concatenate([quads, self.add_plumes(rows, plan, seed) + len(spots)])
        spots, skins, dye, facts, look, bones, weights = [np.concatenate(column) for column in zip(*rows)]
        quads, counts = self.sort_slots(quads, bones, weights)
        order, index = order_by_use(quads, len(spots))
        spots, skins, dye, facts, look, bones, weights = [column[order] for column in (spots, skins, dye, facts, look, bones, weights)]
        return {
            "spot": Steps(quantize(spots * self.module.SCALE, self.step), 3), "normal": pack_normals(skins).ravel(), "dye": to_bytes(dye).ravel(), "facts": facts.ravel(), "look": look.ravel(),
            "bones": bones.ravel(), "weights": weights.ravel(), "index": Steps(index, 1),
        }, counts

    def add_plumes(self, rows, plan, seed):
        """Пера крил лягають у той самий шар, що й пасма, тож не коштують окремого виклику."""
        plumes = [plume for plume in self.module.build_plumes() if plan["parts"] > 1 or plume.row == 0]
        spots, skins, uvs, owner, faces, spark = shape_plumes(plumes, plan["parts"], 1, seed)
        count = len(spots)
        dye = np.array([plume.dye for plume in plumes])[owner]
        shade = np.array([[1.0, 0.95, 0.72][plume.row] for plume in plumes])[owner]
        facts = np.stack([to_bytes(shade), np.zeros(count, np.uint8), np.zeros(count, np.uint8), np.full(count, 255, np.uint8)], 1)
        look = np.stack([to_bytes(uvs[:, 0]), to_bytes(uvs[:, 1]), np.full(count, 3, np.uint8), to_bytes(spark[owner])], 1)
        bones, weights = np.zeros((count, 4), np.uint8), np.zeros((count, 4), np.uint8)
        bones[:, 0], weights[:, 0] = np.array([self.bones.index(plume.bone) for plume in plumes])[owner], 255
        rows.append((spots, skins, dye, facts, look, bones, weights))
        return faces


def split_matters(faces, matter):
    """Шейдер бере матеріал з однієї вершини трикутника: на стику вершини роздвоюються, щоб матеріал був той самий у всіх трьох."""
    wanted = np.repeat(np.sort(matter[faces], 1)[:, 1:2], 3, 1)
    foreign = matter[faces] != wanted
    extra, at = np.unique(np.stack([faces[foreign], wanted[foreign]], 1), axis=0, return_inverse=True)
    faces = faces.copy()
    faces[foreign] = len(matter) + at.reshape(-1)
    return faces, np.concatenate([np.arange(len(matter)), extra[:, 0]]).astype(int), np.concatenate([matter, extra[:, 1]])


def order_by_use(faces, count):
    """Вершини йдуть у порядку першого вжитку: індекси стискаються вдвічі краще, а крок між ними малий."""
    flat = faces.reshape(-1)
    order = flat[np.sort(np.unique(flat, return_index=True)[1])]
    numbers = np.empty(count, int)
    numbers[order] = np.arange(len(order))
    return order, numbers[flat]


def build_beast(name, cell):
    module = importlib.import_module(f"species.{name}")
    beast = Beast(module, cell)
    facts = {"name": name, "step": beast.step, "unit": module.SCALE, **beast.measure_body(), "sockets": beast.find_sockets(), "bones": [{"name": bone, "parent": beast.bones.index(parent) if parent else -1, "at": np.round(spot * module.SCALE, 5).tolist()} for bone, parent, spot in beast.rig], **module.FACTS}
    near, far, counts = {}, {}, []
    for at, plan in enumerate(LODS):
        plan = {**plan, **getattr(module, "PLANS", {}).get(at, {})}
        cards = {"c": beast.build_cards(plan, 3 + at)} if module.HAS_CARDS else {}
        parts = {"b": beast.build_body(plan, sum(sum(slots) for _, slots in cards.values())), **cards}
        counts.append({kind: slots for kind, (_, slots) in parts.items()})
        (near if at == 0 else far).update({f"{kind}{at}.{key}": value for kind, (rows, _) in parts.items() for key, value in rows.items()})
    files = [write_pack(OUT / f"{name}.bin", {**facts, "triangles": counts}, far), write_pack(OUT / f"{name}-near.bin", {"name": name}, near)]
    return {"name": name, "triangles": [{kind: sum(slots) for kind, slots in row.items()} for row in counts], "files": files}


def update_manifest(rows):
    path = OUT / "manifest.json"
    known = json.loads(path.read_text()) if path.exists() else {"models": []}
    kept = [row for row in known["models"] if row["name"] not in {new["name"] for new in rows}]
    models = sorted([*kept, *rows], key=lambda row: row["name"])
    path.write_text(json.dumps({"author": "char.holota.family", "licence": "власна робота, процедурне ліплення scripts/world3d/creatures", "status": "prototype", "models": models}, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    wanted = [word for word in sys.argv[1:] if not word.startswith("-")]
    cell = float(next((word[7:] for word in sys.argv if word.startswith("--cell=")), 0.004))
    if "--atlas" in sys.argv or not (OUT / "strands.webp").exists():
        paint_atlas(OUT / "strands.webp")
    done = [build_beast(name, cell) for name in wanted]
    update_manifest(done)
    print(json.dumps(done))
