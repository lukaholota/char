import { Matrix4, Vector3 } from "three";
import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import type { SurfaceLayer } from "./surface-layers";

/// Зелений гай: green, споріднений olive, акцент gold. Осінній: autumn, споріднений gold, акцент rust.
export type Season = "green" | "olive" | "gold" | "autumn" | "rust";
type Spot = [number, number, number];
type Species = {
  height: number; trunk: number; lowest: number; reach: number; limbs: number; rise: number; forks: number; clump: number; cards: number; cell: readonly [number, number];
  weep: number; topping: number; bark: Tint; layer: "bark" | "birch"; leaves: Record<Season, Tint>;
};

const OAK: Species = { height: 7.9, trunk: 0.36, lowest: 0.32, reach: 2.9, limbs: 9, rise: 0.5, forks: 3, clump: 0.95, cards: 17, cell: [0, 0], weep: 0, topping: 0.5, bark: [0.85, 0.8, 0.74], layer: "bark", leaves: { green: [0.27, 0.36, 0.12], olive: [0.39, 0.38, 0.12], gold: [0.68, 0.48, 0.15], autumn: [0.64, 0.36, 0.13], rust: [0.5, 0.25, 0.12] } };
const MAPLE: Species = { ...OAK, height: 8.6, trunk: 0.27, reach: 2.3, limbs: 10, rise: 0.85, clump: 0.86, cell: [0, 1], topping: 0.6, bark: [1, 0.96, 0.9], leaves: { green: [0.3, 0.4, 0.14], olive: [0.43, 0.42, 0.13], gold: [0.82, 0.56, 0.16], autumn: [0.76, 0.42, 0.14], rust: [0.68, 0.27, 0.12] } };
const BIRCH: Species = { ...OAK, height: 8, trunk: 0.13, lowest: 0.3, reach: 1.5, limbs: 13, rise: 1.05, forks: 2, clump: 0.68, cards: 10, cell: [1, 0], weep: 0.75, topping: 0.5, bark: [1, 1, 1], layer: "birch", leaves: { green: [0.38, 0.46, 0.16], olive: [0.52, 0.5, 0.17], gold: [0.9, 0.68, 0.2], autumn: [0.84, 0.58, 0.19], rust: [0.74, 0.42, 0.15] } };

export type TreeCrown = { from: number; to: number; reach: number };
/// Де листя може закрити героя (мм при scale 1): розтин світу відводить крону з погляду.
export const TREE_CROWNS: Record<string, TreeCrown> = {
  oak: { from: 2000, to: 10900, reach: 4500 },
  birch: { from: 1800, to: 9300, reach: 2500 },
  pine: { from: 450, to: 10600, reach: 2900 },
  deadTree: { from: 2250, to: 6200, reach: 2250 },
};

export const pick = <T,>(items: readonly T[], dice: Dice): T => items[Math.floor(dice.roll() * items.length)];
export const vary = (tint: Tint, dice: Dice, spread = 0.16): Tint => { const by = dice.between(1 - spread, 1 + spread); return [tint[0] * by * dice.between(0.92, 1.1), tint[1] * by, tint[2] * by]; };

export const drawOak = (writer: MeshWriter, dice: Dice, season: Season) => growUnevenly(writer, dice, () => drawLeafTree(writer, dice, season, dice.roll() < 0.6 ? OAK : MAPLE));
export const drawBirch = (writer: MeshWriter, dice: Dice, season: Season) => growUnevenly(writer, dice, () => drawLeafTree(writer, dice, season, BIRCH));
export const drawPine = (writer: MeshWriter, dice: Dice) => growUnevenly(writer, dice, () => drawFir(writer, dice));

/// Сусідні дерева різняться зростом до півтора раза й хиляться, а корені лишаються на землі: зсув, а не поворот.
function growUnevenly(writer: MeshWriter, dice: Dice, draw: () => void) {
  const [tall, wide, lean, side] = [dice.between(0.72, 1.12), dice.between(0.86, 1.02), dice.between(0, 0.085), dice.roll() * 6.283];
  writer.within(new Matrix4().makeShear(0, 0, Math.sin(side) * lean, Math.cos(side) * lean, 0, 0).scale(new Vector3(wide, tall, wide)), draw);
}

/// Гілка з аркуша росте від кореня вздовж way; нормаль задає крона, а не картка, тож світло лягає на обʼєм.
function putSprig(writer: MeshWriter, root: Vector3, way: Vector3, across: Vector3, normal: Vector3, frame: readonly [u: number, v: number, width: number, height: number], sway: number) {
  const corner = (side: number, along: number): Spot => root.clone().addScaledVector(across, side).addScaledVector(way, along).toArray() as Spot;
  const facing = normal.toArray() as Spot;
  const [u, v, width, height] = frame;
  writer.quad(corner(-0.5, 0), corner(0.5, 0), corner(0.5, 1), corner(-0.5, 1), { normals: [facing, facing, facing, facing], uvs: [[u, v], [u + width, v], [u + width, v + height], [u, v + height]], sway: [sway * 0.6, sway * 0.6, sway, sway] });
}

const findCellFrame = ([column, row]: readonly [number, number]) => [column * 0.5 + 0.004, row ? 0.004 : 0.504, 0.492, 0.492] as const;

/// Стовбур гнеться, розширюється до землі й тримається за неї коренями.
function drawTrunk(writer: MeshWriter, dice: Dice, height: number, radius: number, layer: SurfaceLayer, bark: Tint, bend = 0): Vector3[] {
  const [leanX, leanZ, phase] = [dice.between(-0.05, 0.05), dice.between(-0.05, 0.05), dice.roll() * 6];
  const heights = [-0.3, 0.05, 0.35, 0.9, ...Array.from({ length: 7 }, (_, index) => 0.9 + ((height - 0.9) * (index + 1)) / 7)];
  const path = heights.map((y) => {
    const curl = bend * (Math.max(0, y / height) ** 1.5 + Math.sin(Math.max(0, y) * 1.5) * 0.24);
    return new Vector3(leanX * y + Math.sin(y * 0.8 + phase) * radius * 0.4 + Math.sin(phase) * curl, y, leanZ * y + Math.cos(y * 0.7 + phase) * radius * 0.4 + Math.cos(phase) * curl);
  });
  const radii = heights.map((y) => radius * (y < 0.9 ? 1 + 0.85 * (1 - Math.max(0, y) / 0.9) ** 2.2 : 1 - ((y - 0.9) / (height - 0.9)) ** 0.9 * 0.84));
  writer.use({ layer, tint: bark, moss: layer === "bark" ? 0.2 : 0 });
  writer.tube(path.map((point) => point.toArray() as Spot), radii, writer.isLight ? 7 : 11, { capStart: false });
  const roots = Math.round(4 + radius * 7);
  for (let root = 0; root < roots; root += 1) {
    const [angle, far] = [(root / roots) * 6.283 + dice.between(-0.3, 0.3), dice.between(2.6, 4.2) + bend * 0.9];
    const arch = 1 + bend * 0.35;
    const at = (out: number, y: number, bend = 0): Spot => [Math.sin(angle + bend) * radius * out, y, Math.cos(angle + bend) * radius * out];
    writer.tube([at(0.55, radius * 1.7), at(1.35, radius * 0.62 * arch), at(far * 0.72, radius * 0.12 * arch, 0.15), at(far, -0.12, 0.28)], [radius * 0.42, radius * 0.4, radius * 0.24, radius * 0.08], writer.isLight ? 4 : 6, { capStart: false, capEnd: false });
  }
  return path;
}

/// Основні гілки виходять із стовбура й галузяться; на кінцях сидять окремі пласкі «хмари» листя, крізь які видно небо.
function drawLeafTree(writer: MeshWriter, dice: Dice, season: Season, species: Species) {
  const height = species.height * dice.between(0.88, 1.12);
  const path = drawTrunk(writer, dice, height * 0.88, species.trunk, species.layer, species.bark);
  const heart = new Vector3(0, height * (species.lowest + 0.95) / 2, 0);
  const clumps: Vector3[] = [path[path.length - 1].clone().add(new Vector3(0, height * 0.02, 0))];
  const sunny = dice.roll() * 6.283;
  for (let index = 0; index < species.limbs; index += 1) clumps.push(...drawLimb(writer, dice, species, path, height, index, sunny));
  const shade = dice.between(0.92, 1.08);
  const leaf = mixTint(species.leaves[season], shade);
  for (const clump of clumps) drawClump(writer, dice, species, clump, heart, height, vary(leaf, dice));
}

/// Дерево тягнеться до світла: з боку sunny гілки довші, тож обрис нерівний.
function drawLimb(writer: MeshWriter, dice: Dice, species: Species, path: readonly Vector3[], height: number, index: number, sunny: number): Vector3[] {
  const share = species.lowest + (0.92 - species.lowest) * ((index + dice.roll() * 0.6) / species.limbs);
  const angle = index * 2.39996 + dice.between(-0.35, 0.35);
  const wide = Math.sin(Math.min(1, ((share - species.lowest) / (1 - species.lowest)) * 0.85 + 0.28) * Math.PI) ** 0.7;
  const reach = Math.max(0.4, species.reach * wide) * dice.between(0.72, 1.08) * (0.86 + 0.2 * Math.cos(angle - sunny));
  const way = new Vector3(Math.sin(angle), species.rise * dice.between(0.6, 1.15), Math.cos(angle)).multiplyScalar(reach * 0.62);
  writer.use({ layer: species.layer, tint: species.bark });
  const tips: Vector3[] = [];
  drawFork(writer, dice, findOnPath(path, share * height), way, Math.max(0.03, species.trunk * 0.42 * (1.15 - share * 0.75)), species.forks, tips);
  return tips;
}

/// Гілка вигинається догори й ділиться навпіл або натроє, доки не стане гілочкою.
function drawFork(writer: MeshWriter, dice: Dice, root: Vector3, way: Vector3, thick: number, forks: number, tips: Vector3[]) {
  const long = way.length();
  const sway = () => new Vector3(dice.between(-0.14, 0.14), dice.between(-0.1, 0.14), dice.between(-0.14, 0.14)).multiplyScalar(long);
  const knee = root.clone().addScaledVector(way, 0.5).add(sway());
  const tip = root.clone().add(way).add(sway()).add(new Vector3(0, long * 0.1, 0));
  const sides = thick > 0.05 ? 6 : thick > 0.018 && !writer.isLight ? 4 : 3;
  /// Найтонші гілочки сховані в листі: легкому профілю вони не потрібні.
  if (!writer.isLight || thick > 0.018) (thick > 0.018 ? writer : writer.aimFine()).tube((sides > 3 ? [root, knee, tip] : [root, tip]).map((point) => point.toArray() as Spot), sides > 3 ? [thick, thick * 0.74, thick * 0.5] : [thick, thick * 0.4], sides, { capStart: false, capEnd: false });
  if (forks <= 1) { tips.push(tip); return; }
  const turn = dice.roll() * 6.283;
  const count = dice.roll() < 0.55 ? 3 : 2;
  for (let fork = 0; fork < count; fork += 1) {
    const side = new Vector3(Math.sin(turn + (fork / count) * 6.283), dice.between(-0.25, 0.5), Math.cos(turn + (fork / count) * 6.283));
    const next = way.clone().normalize().multiplyScalar(0.8).addScaledVector(side, 0.72).normalize().multiplyScalar(long * dice.between(0.55, 0.85));
    drawFork(writer, dice, fork ? knee.clone().lerp(tip, dice.between(0.3, 1)) : tip, next, thick * 0.5, forks - 1, tips);
  }
}

function findOnPath(path: readonly Vector3[], y: number): Vector3 {
  const index = Math.max(1, path.findIndex((point) => point.y >= y));
  const [low, high] = [path[index - 1], path[index]];
  return low.clone().lerp(high, Math.min(1, Math.max(0, (y - low.y) / (high.y - low.y))));
}

function drawClump(writer: MeshWriter, dice: Dice, species: Species, middle: Vector3, heart: Vector3, height: number, leaf: Tint) {
  const bulk = dice.between(0.6, 1.25);
  const size = species.clump * bulk;
  /// Менше карток — більші картки, кінчик на тому самому місці: крона лишається так само густою й широкою.
  const [cards, broad] = writer.isLight ? [Math.round(species.cards * bulk * 0.4), 1.5] : [Math.round(species.cards * bulk), 1];
  for (let card = 0; card < cards; card += 1) {
    const [lift, turn] = [1 - ((card + 0.5) / cards) * 1.7, card * 2.39996 + dice.roll()];
    const flat = Math.sqrt(Math.max(0, 1 - lift * lift));
    const out = new Vector3(Math.sin(turn) * flat, lift * species.topping, Math.cos(turn) * flat);
    const long = species.clump * dice.between(0.7, 1.05) * broad;
    const way = out.clone().add(new Vector3(dice.between(-0.4, 0.4), 0.15 - species.weep, dice.between(-0.4, 0.4))).normalize().multiplyScalar(long);
    const root = middle.clone().addScaledVector(out, size * dice.between(0.05, 0.6) - long * (1 - 1 / broad));
    const tip = root.clone().add(way);
    const across = way.clone().cross(new Vector3(dice.between(-1, 1), dice.between(0.2, 1), dice.between(-1, 1))).normalize().multiplyScalar(long);
    const normal = tip.clone().sub(heart).normalize().addScaledVector(out, 0.8).add(new Vector3(0, 0.45, 0)).normalize();
    const shade = (0.46 + 0.54 * Math.min(1, tip.distanceTo(heart) / (species.reach * 1.25)) * (0.62 + 0.38 * Math.min(1, Math.max(0, lift + 0.6)))) * dice.between(0.88, 1.12);
    const leaves = card % 2 ? writer.aimFine() : writer;
    leaves.use({ layer: "twigs", tint: [leaf[0] * shade, leaf[1] * shade, leaf[2] * shade] });
    putSprig(leaves, root, way, across, normal, findCellFrame(species.cell), 0.25 + 0.5 * (tip.y / height));
  }
}

const FIR: Tint = [1.4, 1.4, 1.3];

/// Ялина: лапи провисають одна на одну, верхні тягнуться вгору. Кожна четверта коротка й темна: вона закриває стовбур, і крона не світиться наскрізь.
function drawFir(writer: MeshWriter, dice: Dice) {
  const height = dice.between(8.2, 9.4);
  const path = drawTrunk(writer, dice, height * 0.97, 0.21, "bark", [0.78, 0.66, 0.58]);
  const tone = vary(FIR, dice, 0.12);
  const [tiers, sunny] = [writer.isLight ? 22 : TIERS, dice.roll() * 6.283];
  for (let tier = 0; tier < tiers; tier += 1) {
    const share = Math.min(1, Math.max(0, (tier + dice.between(-0.35, 0.35)) / (tiers - 1)));
    const root = findOnPath(path, height * (0.12 + share * 0.86));
    const [count, broad] = [Math.round(9 - share * 4.5), dice.between(0.82, 1.12)];
    for (let index = 0; index < count; index += 1) {
      const angle = (index / count) * 6.283 + tier * 1.1 + dice.between(-0.3, 0.3);
      const isCore = index % 4 === 3;
      const length = ((1 - share) ** 0.95 * 1.9 + 0.16) * (isCore ? 0.5 : dice.between(0.68, 1.12) * broad * (1 + 0.12 * Math.cos(angle - sunny)));
      drawBough(isCore || (index + tier) % 2 ? writer : writer.aimFine(), dice, root, angle, length, share, isCore ? [tone[0] * 0.42, tone[1] * 0.45, tone[2] * 0.48] : tone);
    }
  }
  const top = path[path.length - 1];
  for (const turn of [0, 1.57]) { writer.use({ layer: "firs", tint: tone }); putSprig(writer, top.clone().add(new Vector3(0, -0.45, 0)), new Vector3(0, 0.95, 0), new Vector3(Math.cos(turn) * 0.26, 0, Math.sin(turn) * 0.26), new Vector3(0, 1, 0), [0.004, 0.004, 0.492, 0.992], 0.7); }
}

const TIERS = 27;

/// Лапа ламається посередині й провисає кінцем: одна пласка картка видавала б себе збоку.
function drawBough(writer: MeshWriter, dice: Dice, root: Vector3, angle: number, length: number, share: number, tone: Tint) {
  const flat = new Vector3(Math.sin(angle), 0, Math.cos(angle));
  /// Картка, розгорнута до ока, а не до неба: збоку лапа має ширину, а не вигляд пилки.
  const roll = dice.between(0.35, 1.05) * (dice.roll() < 0.5 ? -1 : 1);
  const across = new Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(Math.cos(roll)).add(new Vector3(0, Math.sin(roll), 0)).multiplyScalar(Math.max(0.36, length * dice.between(0.5, 0.68)));
  const droop = -0.62 + share * 1.1 + dice.between(-0.14, 0.14);
  const normal = flat.clone().multiplyScalar(0.6).add(new Vector3(0, 0.8, 0)).normalize();
  const [column, shade] = [dice.roll() < 0.5 ? 0.004 : 0.504, dice.between(0.72, 1.2)];
  const near = flat.clone().multiplyScalar(length * 0.5).add(new Vector3(0, (droop + 0.12) * length * 0.5, 0));
  const far = flat.clone().multiplyScalar(length * 0.5).add(new Vector3(0, (droop - 0.12) * length * 0.5, 0));
  const sway = 0.2 + share * 0.45;
  /// Легкий профіль лишає лапу пласкою: конус тримає кількість лап, а не їхній злам.
  if (writer.isLight) {
    writer.use({ layer: "firs", tint: [tone[0] * shade * 0.85, tone[1] * shade * 0.85, tone[2] * shade * 0.85] });
    return putSprig(writer, root, near.add(far), across, normal, [column, 0.004, 0.492, 0.992], sway);
  }
  /// Біля стовбура темніше: світло туди не доходить.
  for (const [from, way, low, part] of [[root, near, 0.004, 0.5], [root.clone().add(near), far, 0.5, 1]] as const) {
    writer.use({ layer: "firs", tint: [tone[0] * shade * part, tone[1] * shade * part, tone[2] * shade * part] });
    putSprig(writer, from, way, across, normal, [column, low, 0.492, 0.496], sway * part);
  }
}

export function drawDeadTree(writer: MeshWriter, dice: Dice) {
  const species: Species = { ...OAK, height: 5.2, trunk: 0.31, lowest: 0.36, reach: 1.45, limbs: 6, rise: 0.75, forks: 4, bark: [1.05, 1.02, 0.98] };
  const path = drawTrunk(writer, dice, species.height, species.trunk, "bark", species.bark, 0.95);
  const sunny = dice.roll() * 6.283;
  for (let index = 0; index < species.limbs; index += 1) drawLimb(writer, dice, species, path, species.height, index, sunny);
}

const BUSH_LEAVES: Record<Season, Tint> = { green: [0.27, 0.36, 0.12], olive: [0.37, 0.37, 0.15], gold: [0.5, 0.41, 0.22], autumn: [0.46, 0.33, 0.19], rust: [0.42, 0.26, 0.17] };

export function drawBush(writer: MeshWriter, dice: Dice, season: Season) {
  const leaf = vary(BUSH_LEAVES[season], dice, 0.08);
  const species: Species = { ...OAK, clump: 0.42, cards: 15, cell: [1, 1], reach: 0.55, topping: 0.85 };
  for (let stem = 0; stem < 6; stem += 1) {
    const [angle, out] = [stem * 2.4 + dice.roll(), stem ? dice.between(0.22, 0.46) : 0];
    const tip = new Vector3(Math.sin(angle) * out, dice.between(0.28, 0.62), Math.cos(angle) * out);
    writer.use({ layer: "bark" });
    writer.tube([[0, -0.1, 0], tip.toArray() as Spot], [0.03, 0.01], 4, { capStart: false, capEnd: false });
    drawClump(writer, dice, species, tip, new Vector3(0, 0.15, 0), 1.1, vary(leaf, dice));
  }
}

export function drawFern(writer: MeshWriter, dice: Dice, season: Season) {
  const tone: Tint = season === "green" || season === "olive" ? [0.62, 0.66, 0.75] : [0.95, 0.66, 0.5];
  for (let frond = 0; frond < 11; frond += 1) {
    const [angle, length, cell] = [(frond / 11) * 6.283 + dice.between(-0.2, 0.2), dice.between(0.55, 0.82), dice.roll() < 0.5 ? 0 : 1];
    const [out, side] = [new Vector3(Math.sin(angle), 0, Math.cos(angle)), new Vector3(Math.cos(angle) * 0.4, 0, -Math.sin(angle) * 0.4)];
    const knee = out.clone().multiplyScalar(length * 0.5).add(new Vector3(0, length * 0.62, 0));
    const normal = out.clone().multiplyScalar(0.35).add(new Vector3(0, 0.9, 0)).normalize();
    const [u, , width, half] = findCellFrame([cell, 0]);
    writer.use({ layer: "ferns", tint: vary(tone, dice) });
    putSprig(writer, new Vector3(0, 0.02, 0), knee, side, normal, [u, 0.504, width, half / 2], 0.3);
    putSprig(writer, knee.clone().add(new Vector3(0, 0.02, 0)), out.clone().multiplyScalar(length * 0.5).add(new Vector3(0, -length * 0.08, 0)), side, normal, [u, 0.504 + half / 2, width, half / 2], 0.6);
  }
}

/// Очерет біля води: кожне стебло — власна вигнута стрічка, тож куртина не має рівного краю картки.
export function drawReeds(writer: MeshWriter, dice: Dice) {
  for (let clump = 0; clump < 4; clump += 1) {
    const [x, z] = [dice.between(-0.55, 0.55), dice.between(-0.35, 0.35)];
    putReeds(writer, dice, { at: [x, -0.15, z], spread: dice.between(0.16, 0.34), high: dice.between(1.25, 2), blades: Math.round(dice.between(12, 22)), heads: Math.round(dice.between(0, 3)), tone: vary([0.62, 0.92, 0.36], dice) });
  }
}

type ReedBed = { at: Spot; spread: number; high: number; blades: number; heads: number; tone: Tint };
export function putReeds(writer: MeshWriter, dice: Dice, { at, spread, high, blades, heads, tone }: ReedBed) {
  const place = () => { const [turn, out] = [dice.roll() * 6.283, Math.sqrt(dice.roll()) * spread]; return new Vector3(at[0] + Math.sin(turn) * out, at[1], at[2] + Math.cos(turn) * out); };
  for (let blade = 0; blade < blades; blade += 1) {
    const [root, turn, tall, wide] = [place(), dice.roll() * 6.283, high * dice.between(0.5, 1), dice.between(0.007, 0.013)];
    const lean = new Vector3(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(tall * dice.between(0.08, 0.38));
    const across = new Vector3(Math.cos(turn), 0, -Math.sin(turn));
    const path = [[0, 0, 0.8], [0.12, 0.42, 1], [0.42, 0.76, 0.8], [1, dice.between(0.86, 1), 0.1]].map(([out, up, width]) => ({ middle: root.clone().addScaledVector(lean, out).add(new Vector3(0, tall * up, 0)), width: wide * width, up }));
    const normal = lean.clone().normalize().multiplyScalar(0.4).add(new Vector3(0, 0.8, 0)).normalize().toArray() as Spot;
    const shade = dice.between(0.75, 1.15);
    for (const [from, to] of writer.isLight ? [[0, 2], [2, 3]] : [[0, 1], [1, 2], [2, 3]]) {
      const [low, top] = [path[from], path[to]];
      const edge = ({ middle, width }: typeof low, side: number) => middle.clone().addScaledVector(across, side * width).toArray() as Spot;
      const lit = shade * (0.55 + 0.5 * (low.up + top.up) / 2);
      writer.use({ layer: "thatch", tint: [tone[0] * lit, tone[1] * lit, tone[2] * lit] });
      writer.quad(edge(low, -1), edge(low, 1), edge(top, 1), edge(top, -1), { normals: [normal, normal, normal, normal], uvs: [[0, low.up * 0.4], [0.05, low.up * 0.4], [0.05, top.up * 0.4], [0, top.up * 0.4]], sway: [low.up, low.up, top.up, top.up].map((up) => up * up * 0.8) as [number, number, number, number] });
    }
  }
  for (let head = 0; head < heads; head += 1) {
    const [root, top] = [place(), high * dice.between(0.82, 1.02)];
    const lean = dice.between(-0.08, 0.08);
    writer.use({ layer: "thatch", tint: tone, sway: 0.7 });
    writer.tube([root.toArray() as Spot, [root.x + lean, at[1] + top, root.z]], [0.009, 0.006], 3, { capStart: false, capEnd: false });
    writer.use({ layer: "leather", tint: [0.34, 0.19, 0.11], sway: 0.7 });
    writer.tube([[root.x + lean, at[1] + top, root.z], [root.x + lean * 1.08, at[1] + top + high * 0.1, root.z]], [0.012, 0.011], 7, { capStart: false, capEnd: false });
    for (const [up, way] of [[0, -1], [1, 1]] as const) writer.at(root.x + lean * (1 + up * 0.08), at[1] + top + high * 0.1 * up, root.z, () => writer.lathe([[0.0115, 0], [0.008, 0.009], [0, 0.013]].map(([radius, y]) => [radius, y] as const), 7), 0, way < 0 ? Math.PI : 0);
  }
}

/// Плющ піднімається від землі, огинає цоколь і отвори й рідшає догори.
export function drawIvy(writer: MeshWriter, dice: Dice, length: number, height: number, thickness: number, openings: readonly (readonly [from: number, to: number])[], sides: readonly number[]) {
  const [u, v, wide, tall] = findCellFrame([1, 1]);
  const [many, big] = writer.isLight ? [3.4, 1.35] : [6.5, 1];
  for (const side of sides) {
    const [middle, spread, top] = [dice.between(-0.42, 0.42) * length, dice.between(0.7, 1.7), height * dice.between(0.45, 0.95)];
    for (let y = 0; y < top; y += 0.2) {
      const reach = spread * (1 - (y / top) ** 1.6) + 0.15;
      for (let index = 0; index < 2 + reach * many; index += 1) {
        const x = middle + dice.between(-reach, reach) + Math.sin(y * 1.7 + middle) * 0.25;
        if (Math.abs(x) > length / 2 - 0.1 || openings.some(([from, to]) => x > from && x < to)) continue;
        const [size, turn, depth] = [dice.between(0.14, 0.28) * big, dice.between(-1.2, 1.2), dice.roll()];
        const lift = 0.035 + depth * 0.15 + 0.13 * Math.min(1, Math.max(0, (0.62 - y) / 0.15));
        const [up, across] = [new Vector3(Math.sin(turn), Math.cos(turn), dice.between(0, 0.45) * side), new Vector3(Math.cos(turn) * side, -Math.sin(turn) * side, dice.between(-0.3, 0.3))];
        /// Зовнішнє молоде листя світле, глибше — у тіні.
        const shade = 0.42 + depth * 0.95;
        writer.use({ layer: "ferns", tint: vary([0.7 * shade, 0.84 * shade, 0.6 * shade], dice, 0.2) });
        putSprig(writer, new Vector3(x, y - 0.1, side * (thickness / 2 + lift)), up.multiplyScalar(size), across.multiplyScalar(size), new Vector3(dice.between(-0.6, 0.6), dice.between(0.1, 0.9), side).normalize(), [u, v, wide, tall], 0.05);
      }
    }
  }
}
