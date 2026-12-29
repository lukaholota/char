/// Спрощує запечені сітки до рівнів деталізації: лишає номери вершин і трикутники, решту даних бере bind_parts.py.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { MeshoptSimplifier as simplifier, MeshoptEncoder as encoder } from "meshoptimizer";
import { simplifyOwnLevel } from "./own_level";

const [folder, ...wanted] = process.argv.slice(2);
/// held — для кожної вершини біти рівнів, на яких вона лишається на місці.
type Plan = { spots: string; index: string; normals?: string; corners?: string; held?: string; parts?: string; kept?: number[]; holds?: string[]; own?: number; levels: number[]; weight: number };
const PLANS: Record<string, Plan> = {
  lute: { spots: "cut/lute-spots", index: "cut/lute-index", normals: "cut/lute-normals", levels: [24_000, 7_000, 2_000, 600], weight: 0.02 },
  rapier: { spots: "cut/rapier-spots", index: "cut/rapier-index", normals: "cut/rapier-normals", levels: [12_000, 3_500, 1_000, 350], weight: 0.02 },
  scabbard: { spots: "cut/scabbard-spots", index: "cut/scabbard-index", normals: "cut/scabbard-normals", levels: [7_000, 2_000, 700, 250], weight: 0.02 },
  head: { spots: "lab-spots", index: "lab-cindex", normals: "lab-normals", corners: "lab-corners", held: "lab-held", levels: [56_000, 11_200], weight: 0.005 },
  "head-far": { spots: "cut/head-far-spots", index: "cut/head-far-index", normals: "cut/head-far-normals", held: "cut/head-far-held", levels: [Infinity, 4_100, 2_000], weight: 0.02 },
};
const readFacts = (name: string) => {
  const { budget, kept = [], holds = [], own } = JSON.parse(readFileSync(`${folder}/cut/${name}.json`, "utf8"));
  return { levels: budget, kept, holds, own, held: existsSync(`${folder}/cut/${name}-held.bin`) ? `cut/${name}-held` : undefined };
};
/// Частини гардероба мають власний запас трикутників, записаний під час запікання.
const findPlan = (name: string): Plan => PLANS[name] ?? { ...Object.fromEntries(["spots", "index", "normals", "parts"].map((key) => [key, `cut/${name}-${key}`])), ...readFacts(name), weight: 0.012 } as Plan;
const isPainted = (name: string) => !PLANS[name] && JSON.parse(readFileSync(`${folder}/cut/${name}.json`, "utf8")).painted === true;
/// Речі, яких на L2–L3 немає зовсім: пасма, що лежать на суцільній шкурі.
const findNear = (name: string): number[] => (PLANS[name] ? [] : JSON.parse(readFileSync(`${folder}/cut/${name}.json`, "utf8")).near ?? []);
const read = <T>(name: string, Kind: new (buffer: ArrayBuffer) => T) => new Kind(Uint8Array.from(readFileSync(`${folder}/${name}.bin`)).buffer);

/// Плями хутра тримають вершини на своїх краях так само, як злами форми.
const addPaint = (normals: Float32Array, shades: Uint8Array) => Float32Array.from({ length: (normals.length / 3) * 4 }, (_, at) => (at % 4 === 3 ? shades[(at >> 2) * 2 + 1] / 255 : normals[(at >> 2) * 3 + (at % 4)]));

const KEPT_AREA = [1, 0.997, 0.95, 0.86];
/// Квадратні метри: річ із долоню видно й здалеку, тож цілою вона не зникає.
const LARGE_AREA = 0.01;

/// Дрібні окремі речі (стібки, заклепки, шнурки) спрощення не прибирає, тож далі вони зникають цілими, від найменших.
function dropSmallParts(index: Uint32Array, spots: Float32Array, parts: Uint16Array, share: number, kept: readonly number[]): Uint32Array {
  const areas = new Float64Array(parts.reduce((most, part) => Math.max(most, part), 0) + 1);
  const spot = (at: number) => [spots[at * 3], spots[at * 3 + 1], spots[at * 3 + 2]];
  for (let at = 0; at < index.length; at += 3) {
    const [a, b, c] = [spot(index[at]), spot(index[at + 1]), spot(index[at + 2])];
    const [u, v] = [b.map((value, axis) => value - a[axis]), c.map((value, axis) => value - a[axis])];
    areas[parts[index[at]]] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  const order = [...areas.keys()].filter((part) => !kept.includes(part)).sort((a, b) => areas[a] - areas[b]);
  let spare = areas.reduce((sum, area) => sum + area, 0) * (1 - share);
  const isGone = new Uint8Array(areas.length);
  for (const part of order) if (areas[part] < LARGE_AREA && (spare -= areas[part]) >= 0) isGone[part] = 1; else break;
  return index.filter((_, at) => !isGone[parts[index[at - (at % 3)]]]);
}

const STEEL = 10;
/// Відблиск на пласі тримається на нормалях: з вагою тканини він розпливався через ребро кіраси вже на рівні 2.
const STEEL_WEIGHT = 3;
const LINING = 8;
const LINING_SEEN = 0.05;
const LINING_DEEP = 0.008;

/// Темна шкіра буває й верхом речі. Підкладка — лише та, за виворотом якої одразу лежить інший матеріал, повернутий назовні.
function findLining(spots: Float32Array, normals: Float32Array, kinds: Uint8Array): Uint8Array {
  const cell = (at: number, x = 0, y = 0, z = 0) => ((Math.floor(spots[at * 3] / LINING_DEEP) + x + 512) * 1024 + Math.floor(spots[at * 3 + 1] / LINING_DEEP) + y + 512) * 1024 + Math.floor(spots[at * 3 + 2] / LINING_DEEP) + z + 512;
  const covers = new Map<number, number[]>();
  kinds.forEach((kind, at) => {
    if (kind === LINING) return;
    const known = covers.get(cell(at));
    if (known) known.push(at); else covers.set(cell(at), [at]);
  });
  const isCovering = (at: number, cover: number) => {
    let [far, deep, turn] = [0, 0, 0];
    for (let axis = 0; axis < 3; axis += 1) {
      const way = spots[cover * 3 + axis] - spots[at * 3 + axis];
      far += way * way;
      deep += way * normals[at * 3 + axis];
      turn += normals[cover * 3 + axis] * normals[at * 3 + axis];
    }
    return far < LINING_DEEP ** 2 && deep < -0.0015 && turn < -0.3;
  };
  const steps = [0, -1, 1];
  return kinds.map((kind, at) => Number(kind === LINING && steps.some((x) => steps.some((y) => steps.some((z) => covers.get(cell(at, x, y, z))?.some((cover) => isCovering(at, cover)))))));
}

const COVER_DEEP = 0.05;
const COVER_ASIDE = 0.01;
const COVER_LAP = 0.035;
/// Нижче поділ гойдається окремо від споду, тож спід прибирати не можна.
const COVER_FLOOR = 1.25;

/// Точки на вільних краях обраних трикутників; збіглі точки вважаємо однією.
function findBorders(index: Uint32Array, spots: Float32Array, isWanted: (corner: number) => boolean): number[] {
  const place = (at: number) => [0, 1, 2].map((axis) => Math.round(spots[at * 3 + axis] * 5e4)).join();
  const sides = new Map<string, { count: number; at: number }>();
  for (let at = 0; at < index.length; at += 1) {
    if (!isWanted(index[at - (at % 3)])) continue;
    const next = at % 3 === 2 ? at - 2 : at + 1;
    const side = [place(index[at]), place(index[next])].sort().join("|");
    sides.set(side, { count: (sides.get(side)?.count ?? 0) + 1, at: index[at] });
  }
  return [...sides.values()].filter(({ count }) => count === 1).map(({ at }) => at);
}

/// Підкладка на 3 мм під річчю після спрощення проступає крізь неї плямами; здалеку її видно лише біля отворів, тож решту прибираємо.
function dropHiddenLining(index: Uint32Array, spots: Float32Array, lining: Uint8Array): Uint32Array {
  const isLining = (at: number) => lining[index[at - (at % 3)]] === 1;
  const cell = (at: number, shift = [0, 0, 0]) => shift.map((step, axis) => Math.floor(spots[at * 3 + axis] / LINING_SEEN) + step).join();
  const borders = new Map<string, number[]>();
  for (const at of findBorders(index, spots, (corner) => lining[corner] === 1)) borders.set(cell(at), [...(borders.get(cell(at)) ?? []), at]);
  const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z])));
  const known = new Map<number, boolean>();
  const isNearBorder = (at: number) => {
    if (!known.has(at)) known.set(at, around.some((shift) => borders.get(cell(at, shift))?.some((edge) => Math.hypot(...[0, 1, 2].map((axis) => spots[at * 3 + axis] - spots[edge * 3 + axis])) < LINING_SEEN)));
    return known.get(at);
  };
  return index.filter((_, at) => !isLining(at) || isNearBorder(index[at - (at % 3)]));
}

/// Спрощена накидка сідає на кольчугу під нею, і та проступає трикутниками. Здалеку сховане глибше за край накидки не потрібне.
function dropCovered(index: Uint32Array, whole: Uint32Array, spots: Float32Array, normals: Float32Array, parts: Uint16Array, kinds: Uint8Array): Uint32Array {
  const cell = (at: number, x = 0, y = 0, z = 0) => ((Math.floor(spots[at * 3] / COVER_DEEP) + x + 512) * 1024 + Math.floor(spots[at * 3 + 1] / COVER_DEEP) + y + 512) * 1024 + Math.floor(spots[at * 3 + 2] / COVER_DEEP) + z + 512;
  const steps = [-1, 0, 1];
  const collect = (from: Iterable<number>) => {
    const cells = new Map<number, number[]>();
    for (const at of from) { const known = cells.get(cell(at)); if (known) known.push(at); else cells.set(cell(at), [at]); }
    return (at: number, isFit: (one: number) => boolean) => steps.some((x) => steps.some((y) => steps.some((z) => cells.get(cell(at, x, y, z))?.some(isFit))));
  };
  const bordersOf = new Map<number, ReturnType<typeof collect>>();
  for (const part of new Set(index.map((at) => parts[at]))) {
    const borders = findBorders(whole, spots, (corner) => parts[corner] === part);
    if (borders.length) bordersOf.set(part, collect(borders));
  }
  // Замкнені рубчики й стібки лежать на пласі та поясі, але їх не закривають.
  const hasTop = collect(new Set(whole.filter((at) => bordersOf.has(parts[at]))));
  const isNearBorder = (top: number) => {
    const part = parts[top];
    return bordersOf.get(part)!(top, (edge) => Math.hypot(...[0, 1, 2].map((axis) => spots[top * 3 + axis] - spots[edge * 3 + axis])) < COVER_LAP);
  };
  const isCovering = (at: number, top: number, side: number) => {
    let [far, deep, turn] = [0, 0, 0];
    for (let axis = 0; axis < 3; axis += 1) {
      const way = spots[top * 3 + axis] - spots[at * 3 + axis];
      far += way * way;
      deep += way * normals[at * 3 + axis] * side;
      turn += normals[top * 3 + axis] * normals[at * 3 + axis] * side;
    }
    return parts[top] !== parts[at] && kinds[top] !== LINING && turn > 0.3 && deep > 0.001 && deep < COVER_DEEP && far - deep * deep < COVER_ASIDE ** 2;
  };
  /// 0 — видно, 1 — лежить під краєм накидки, 2 — сховане глибоко.
  const known = new Map<number, number>();
  const measureCover = (at: number) => {
    if (!known.has(at)) {
      let isUnder = false;
      const isDeep = spots[at * 3 + 1] > COVER_FLOOR && hasTop(at, (top) => isCovering(at, top, kinds[at] === LINING ? -1 : 1) && ((isUnder = true), !isNearBorder(top)));
      known.set(at, isDeep ? 2 : Number(isUnder));
    }
    return known.get(at)!;
  };
  return index.filter((_, at) => {
    const covers = [0, 1, 2].map((corner) => measureCover(index[at - (at % 3) + corner]));
    return Math.min(...covers) === 0 || Math.max(...covers) < 2;
  });
}

type Doubled = { own: Uint32Array; step: Int32Array };

/// Видима підкладка — копія верху з перевернутими трикутниками. Спрощена окремо, вона розходиться з верхом і проступає крізь нього смугами, тож спрощуємо лише верх, а її відбудовуємо з нього.
function splitDoubles(index: Uint32Array, parts: Uint16Array, kinds: Uint8Array): Doubled {
  const [spotsFrom, facesFrom] = [new Map<number, number>(), new Map<number, number>()];
  parts.forEach((part, at) => { if (!spotsFrom.has(part)) spotsFrom.set(part, at); });
  for (let at = 0; at < index.length; at += 3) if (!facesFrom.has(parts[index[at]])) facesFrom.set(parts[index[at]], at);
  const step = new Int32Array(parts.length);
  const isDouble = new Uint8Array(spotsFrom.size);
  const order = [...spotsFrom.keys()].sort((a, b) => a - b);
  const endOf = (from: Map<number, number>, part: number, last: number) => from.get(part + 1) ?? last;
  for (const part of order.slice(1)) {
    const [top, own] = [facesFrom.get(part - 1) ?? -1, facesFrom.get(part) ?? -1];
    const [length, shift] = [own - top, spotsFrom.get(part)! - spotsFrom.get(part - 1)!];
    if (top < 0 || own < 0 || kinds[spotsFrom.get(part)!] === LINING || endOf(facesFrom, part, index.length) - own !== length) continue;
    let isSame = true;
    for (let at = 0; at < length && isSame; at += 3) isSame = [0, 1, 2].every((corner) => index[own + at + corner] === index[top + at + 2 - corner] + shift);
    if (!isSame) continue;
    isDouble[part] = 1;
    step.fill(shift, spotsFrom.get(part - 1)!, spotsFrom.get(part)!);
  }
  return { own: index.filter((_, at) => !isDouble[parts[index[at - (at % 3)]]]), step };
}

function addDoubles(index: Uint32Array, step: Int32Array): Uint32Array {
  const doubled: number[] = [];
  for (let at = 0; at < index.length; at += 3) if (step[index[at]]) doubled.push(...[2, 1, 0].map((corner) => index[at + corner] + step[index[at + corner]]));
  return Uint32Array.from([...index, ...doubled]);
}

const SWING_ANGLE = 0.5;
const HIP = 0.95;
const ease = (from: number, to: number, value: number) => { const share = Math.min(1, Math.max(0, (value - from) / (to - from))); return share * share * (3 - 2 * share); };

/// Поділ іде за стегнами: полотно, рівне в спокої й спрощене до кутів, у ході розходилося з каймою на сантиметри. Тож спрощувач бачить і зсув кожної ноги в кроці (як тримач skirt у wear.py).
function addSwing(facing: Float32Array, spots: Float32Array, parts: Uint16Array, holds: readonly string[], size: number): Float32Array {
  const made = new Float32Array((facing.length / 3) * 5);
  for (let at = 0; at < facing.length / 3; at += 1) {
    made.set(facing.subarray(at * 3, at * 3 + 3), at * 5);
    if (holds[parts[at]] !== "skirt") continue;
    const [x, y] = [spots[at * 3], spots[at * 3 + 1]];
    const reach = (ease(0.98, 0.72, y) * Math.max(0, HIP - y) * SWING_ANGLE) / size;
    const left = ease(-0.11, 0.11, x);
    made.set([reach * left, reach * (1 - left)], at * 5 + 3);
  }
  return made;
}

await Promise.all([simplifier.ready, encoder.ready]);
for (const name of wanted.length ? wanted : Object.keys(PLANS)) {
  const plan = findPlan(name);
  let spots: Float32Array = read(plan.spots, Float32Array);
  let index: Uint32Array = read(plan.index, Uint32Array);
  if (plan.corners) {
    const corners = read(plan.corners, Uint32Array);
    const spread = new Float32Array(corners.length * 3);
    corners.forEach((spot, at) => spread.set(spots.subarray(spot * 3, spot * 3 + 3), at * 3));
    spots = spread;
  }
  const normals = plan.normals ? read(plan.normals, Float32Array) : new Float32Array(spots.length);
  const held = plan.held ? read(plan.held, Uint8Array) : null;
  const paint = isPainted(name) ? read(plan.spots.replace(/spots$/, "shades"), Uint8Array) : null;
  const parts = plan.parts && (read(plan.parts, Uint16Array));
  const kinds = parts && read(plan.spots.replace(/spots$/, "kinds"), Uint8Array);
  const turned = kinds ? normals.map((value, at) => (kinds[(at / 3) | 0] === STEEL ? value * STEEL_WEIGHT : value)) : normals;
  const swings = parts && plan.holds?.includes("skirt");
  const facing = paint ? addPaint(turned, paint) : swings ? addSwing(turned, spots, parts, plan.holds!, simplifier.getScale(spots, 3)) : turned;
  const width = (facing.length * 3) / spots.length;
  const weights = Array.from({ length: width }, (_, at) => (at < 3 || paint ? plan.weight : 1));
  const { own, step } = parts && kinds ? splitDoubles(index, parts, kinds) : { own: index, step: new Int32Array(spots.length / 3) };
  const rounds = own.length < index.length ? 4 : 1;
  const whole = own;
  index = own;
  const near = findNear(name);
  for (const [level, triangles] of plan.levels.entries()) {
    // Краї різних речей, що збігаються точка в точку, спрощувач вважає замкненими; мікрозсув їх розводить.
    if (parts && level === 0) spots = spots.map((value, at) => value + parts[(at / 3) | 0] * 1.2e-7);
    if (kinds && level === 1) index = dropHiddenLining(index, spots, findLining(spots, normals, kinds));
    if (parts && level === 2) index = index.filter((_, at) => !near.includes(parts[index[at - (at % 3)]]));
    if (parts && level) index = dropSmallParts(index, spots, parts, KEPT_AREA[level], plan.kept ?? []);
    if (parts && kinds && level > 1) index = dropCovered(index, whole, spots, normals, parts, kinds);
    let error = 0;
    let used = addDoubles(index, step);
    for (let round = 0; round < rounds && used.length > triangles * 3; round += 1) {
      const target = Math.floor((index.length * triangles) / used.length) * 3;
      [index, error] = simplifier.simplifyWithAttributes(index, spots, 3, facing, width, weights, held && held.map((levels) => (levels >> level) & 1), target, 1, parts || !level ? [] : ["Prune"]);
      used = addDoubles(index, step);
    }
    const [remap, count] = encoder.reorderMesh(used, true, true);
    const keep = new Uint32Array(count);
    remap.forEach((to: number, from: number) => { if (to !== 0xffffffff) keep[to] = from; });
    writeFileSync(`${folder}/cut/${name}-lod${level}-keep.bin`, keep);
    writeFileSync(`${folder}/cut/${name}-lod${level}-index.bin`, used);
    console.log(name, level, "tris", used.length / 3, "verts", count, "err mm", (error * simplifier.getScale(spots, 3) * 1000).toFixed(2));
  }
  if (plan.own) simplifyOwnLevel(folder, name, plan.own);
}
