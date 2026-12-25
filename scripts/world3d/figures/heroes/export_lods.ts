/// Спрощує запечені сітки до рівнів деталізації: лишає номери вершин і трикутники, решту даних бере bind_parts.py.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptSimplifier as simplifier, MeshoptEncoder as encoder } from "meshoptimizer";

const [folder, ...wanted] = process.argv.slice(2);
type Plan = { spots: string; index: string; normals?: string; corners?: string; parts?: string; levels: number[]; weight: number };
const PLANS: Record<string, Plan> = {
  lute: { spots: "cut/lute-spots", index: "cut/lute-index", normals: "cut/lute-normals", levels: [24_000, 7_000, 2_000, 600], weight: 0.02 },
  rapier: { spots: "cut/rapier-spots", index: "cut/rapier-index", normals: "cut/rapier-normals", levels: [12_000, 3_500, 1_000, 350], weight: 0.02 },
  scabbard: { spots: "cut/scabbard-spots", index: "cut/scabbard-index", normals: "cut/scabbard-normals", levels: [7_000, 2_000, 700, 250], weight: 0.02 },
  head: { spots: "lab-spots", index: "lab-cindex", corners: "lab-corners", levels: [56_000, 11_000, 3_800, 1_300], weight: 0 },
};
/// Частини гардероба мають власний запас трикутників, записаний під час запікання.
const findPlan = (name: string): Plan => PLANS[name] ?? { ...Object.fromEntries(["spots", "index", "normals", "parts"].map((key) => [key, `cut/${name}-${key}`])), levels: JSON.parse(readFileSync(`${folder}/cut/${name}.json`, "utf8")).budget, weight: 0.012 } as Plan;
const read = <T>(name: string, Kind: new (buffer: ArrayBuffer) => T) => new Kind(Uint8Array.from(readFileSync(`${folder}/${name}.bin`)).buffer);

const KEPT_AREA = [1, 0.997, 0.95, 0.86];

/// Дрібні окремі речі (стібки, заклепки, шнурки) спрощення не прибирає, тож далі вони зникають цілими, від найменших.
function dropSmallParts(index: Uint32Array, spots: Float32Array, parts: Uint16Array, kept: number): Uint32Array {
  const areas = new Float64Array(parts.reduce((most, part) => Math.max(most, part), 0) + 1);
  const spot = (at: number) => [spots[at * 3], spots[at * 3 + 1], spots[at * 3 + 2]];
  for (let at = 0; at < index.length; at += 3) {
    const [a, b, c] = [spot(index[at]), spot(index[at + 1]), spot(index[at + 2])];
    const [u, v] = [b.map((value, axis) => value - a[axis]), c.map((value, axis) => value - a[axis])];
    areas[parts[index[at]]] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  const order = [...areas.keys()].sort((a, b) => areas[a] - areas[b]);
  let spare = areas.reduce((sum, area) => sum + area, 0) * (1 - kept);
  const isGone = new Uint8Array(areas.length);
  for (const part of order) if ((spare -= areas[part]) >= 0) isGone[part] = 1; else break;
  return index.filter((_, at) => !isGone[parts[index[at - (at % 3)]]]);
}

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

/// Підкладка на 3 мм під річчю після спрощення проступає крізь неї плямами; здалеку її видно лише біля отворів, тож решту прибираємо.
function dropHiddenLining(index: Uint32Array, spots: Float32Array, lining: Uint8Array): Uint32Array {
  const place = (at: number) => [0, 1, 2].map((axis) => Math.round(spots[at * 3 + axis] * 5e4)).join();
  const isLining = (at: number) => lining[index[at - (at % 3)]] === 1;
  const sides = new Map<string, { count: number; at: number }>();
  for (let at = 0; at < index.length; at += 1) {
    if (!isLining(at)) continue;
    const next = at % 3 === 2 ? at - 2 : at + 1;
    const side = [place(index[at]), place(index[next])].sort().join("|");
    sides.set(side, { count: (sides.get(side)?.count ?? 0) + 1, at: index[at] });
  }
  const cell = (at: number, shift = [0, 0, 0]) => shift.map((step, axis) => Math.floor(spots[at * 3 + axis] / LINING_SEEN) + step).join();
  const borders = new Map<string, number[]>();
  for (const { count, at } of sides.values()) if (count === 1) borders.set(cell(at), [...(borders.get(cell(at)) ?? []), at]);
  const around = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z])));
  const known = new Map<number, boolean>();
  const isNearBorder = (at: number) => {
    if (!known.has(at)) known.set(at, around.some((shift) => borders.get(cell(at, shift))?.some((edge) => Math.hypot(...[0, 1, 2].map((axis) => spots[at * 3 + axis] - spots[edge * 3 + axis])) < LINING_SEEN)));
    return known.get(at);
  };
  return index.filter((_, at) => !isLining(at) || isNearBorder(index[at - (at % 3)]));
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
  const weights = [plan.weight, plan.weight, plan.weight];
  const parts = plan.parts && (read(plan.parts, Uint16Array));
  const kinds = parts && read(plan.spots.replace(/spots$/, "kinds"), Uint8Array);
  const { own, step } = parts && kinds ? splitDoubles(index, parts, kinds) : { own: index, step: new Int32Array(spots.length / 3) };
  const rounds = own.length < index.length ? 4 : 1;
  index = own;
  for (const [level, triangles] of plan.levels.entries()) {
    // Краї різних речей, що збігаються точка в точку, спрощувач вважає замкненими; мікрозсув їх розводить.
    if (parts && level === 0) spots = spots.map((value, at) => value + parts[(at / 3) | 0] * 1.2e-7);
    if (kinds && level === 1) index = dropHiddenLining(index, spots, findLining(spots, normals, kinds));
    if (parts && level) index = dropSmallParts(index, spots, parts, KEPT_AREA[level]);
    let error = 0;
    let used = addDoubles(index, step);
    for (let round = 0; round < rounds && used.length > triangles * 3; round += 1) {
      const target = Math.floor((index.length * triangles) / used.length) * 3;
      [index, error] = simplifier.simplifyWithAttributes(index, spots, 3, normals, 3, weights, null, target, 1, parts || !level ? [] : ["Prune"]);
      used = addDoubles(index, step);
    }
    const [remap, count] = encoder.reorderMesh(used, true, true);
    const keep = new Uint32Array(count);
    remap.forEach((to: number, from: number) => { if (to !== 0xffffffff) keep[to] = from; });
    writeFileSync(`${folder}/cut/${name}-lod${level}-keep.bin`, keep);
    writeFileSync(`${folder}/cut/${name}-lod${level}-index.bin`, used);
    console.log(name, level, "tris", used.length / 3, "verts", count, "err mm", (error * simplifier.getScale(spots, 3) * 1000).toFixed(2));
  }
}
