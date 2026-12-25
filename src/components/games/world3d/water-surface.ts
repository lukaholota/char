import { BufferAttribute, BufferGeometry } from "three";
import type { PropNode, WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { FALL_REACH } from "./water-fall";

const BEYOND = [4, 12, 28, 60, 120, 230];
const MARSH_BEYOND = [4];
const FINEST = 0.3;
const MOST_CELLS = 12_000;
const WHEEL_TALL = 5.2;

export type WaterPlace = { node: WaterNode; ground: Ground; speed: number; falls: readonly WaterNode[]; brinks: readonly WaterNode[] };
type Grid = { columns: number; rows: number; x: Float32Array; z: Float32Array; depth: Float32Array };

/// Сітка у власних осях води: z — уздовж течії. stream — швидкість, глибина й збурення; bank — метри до берега.
export function buildWaterSurface(place: WaterPlace): BufferGeometry {
  const grid = layGrid(place);
  const bank = measureBank(grid);
  const stream = new Float32Array(grid.x.length * 4);
  for (let index = 0; index < grid.x.length; index += 1) {
    const spot = findSpot(place.node, grid.x[index], grid.z[index]);
    const [flowX, flowZ] = steerFlow(grid, bank, index, place.speed * (1 + 1.7 * Math.max(0, ...place.brinks.map((fall) => findPull(fall, spot)))));
    stream.set([flowX, flowZ, grid.depth[index], findChurn(place, spot)], index * 4);
  }
  return writeGeometry(grid, stream, bank);
}

/// Біля краю карти вода тягнеться далі, у туман, а болото одразу міліє.
function layGrid({ node, ground }: WaterPlace): Grid {
  const [width, length, level] = [node.size[0] / 1000, node.size[2] / 1000, node.at[1] / 1000];
  const step = Math.max(FINEST, Math.sqrt((width * length) / MOST_CELLS));
  const columns = Math.max(2, Math.ceil(width / step)) + 1;
  const steps = Math.max(2, Math.ceil(length / step));
  const lines = Array.from({ length: steps + 1 }, (_, index) => (index / steps - 0.5) * length);
  const isMarsh = node.style === "marsh";
  const reach = isMarsh ? MARSH_BEYOND : BEYOND;
  if (isAtEdge(ground, findSpot(node, 0, -length / 2))) lines.unshift(...reach.map((far) => -length / 2 - far).reverse());
  if (isAtEdge(ground, findSpot(node, 0, length / 2))) lines.push(...reach.map((far) => length / 2 + far));
  const count = columns * lines.length;
  const grid: Grid = { columns, rows: lines.length, x: new Float32Array(count), z: new Float32Array(count), depth: new Float32Array(count) };
  for (let index = 0; index < count; index += 1) {
    const [share, z] = [(index % columns) / (columns - 1) - 0.5, lines[Math.floor(index / columns)]];
    const x = share * width * (1 + Math.max(0, Math.abs(z) - length / 2) / 30);
    const spot = findSpot(node, x, z);
    const under = ground.findHeight(spot.x, spot.z);
    grid.x[index] = x;
    grid.z[index] = z;
    grid.depth[index] = under === null ? (isMarsh ? -0.1 : 1.2 * (1 - Math.abs(share) * 2)) : level - under;
  }
  return grid;
}

type Spot = { x: number; z: number };

function findSpot(node: WaterNode, x: number, z: number): Spot {
  const flat = rotateFlat(x, z, node.yaw);
  return { x: node.at[0] / 1000 + flat.x, z: node.at[2] / 1000 + flat.z };
}

function isAtEdge({ edge }: Ground, { x, z }: Spot): boolean {
  return !!edge && (x < edge.minX + 1 || x > edge.maxX - 1 || z < edge.minZ + 1 || z > edge.maxZ - 1);
}

/// Відстань до суші від самої ватерлінії, а не від вузла сітки: край виходить плавний, без сходинок.
function measureBank({ columns, rows, x, z, depth }: Grid): Float32Array {
  const bank = Float32Array.from(depth, (value) => (value > 0 ? 40 : 0));
  const relax = (index: number, column: number, row: number, across: number, along: number) => {
    if (column + across < 0 || column + across >= columns || row + along < 0 || row + along >= rows || depth[index] <= 0) return;
    const other = index + along * columns + across;
    const far = Math.hypot(x[other] - x[index], z[other] - z[index]);
    bank[index] = Math.min(bank[index], depth[other] <= 0 ? (far * depth[index]) / (depth[index] - depth[other]) : bank[other] + far);
  };
  for (let index = 0; index < bank.length; index += 1) for (const [across, along] of [[1, 0], [0, 1], [1, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]) relax(index, index % columns, Math.floor(index / columns), across, along);
  for (let index = bank.length - 1; index >= 0; index -= 1) for (const [across, along] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) relax(index, index % columns, Math.floor(index / columns), across, along);
  return bank;
}

/// Біля берега течія слабне й повертає вздовж нього.
function steerFlow({ columns, x, z }: Grid, bank: Float32Array, index: number, speed: number): [number, number] {
  const slope = (from: number, to: number, line: Float32Array) => (bank[to] === undefined || bank[from] === undefined ? 0 : (bank[to] - bank[from]) / (line[to] - line[from]));
  const column = index % columns;
  const [awayX, awayZ] = [slope(column ? index - 1 : index, column < columns - 1 ? index + 1 : index, x), slope(index - columns, index + columns, z)];
  const far = Math.min(1, bank[index] / 1.6);
  const into = Math.min(0, awayZ * speed) * (1 - far);
  const slowed = 0.4 + 0.6 * far;
  return [-awayX * into * slowed, (speed - awayZ * into) * slowed];
}

function findChurn({ node, ground, falls, brinks }: WaterPlace, spot: Spot): number {
  const level = node.at[1] / 1000;
  const flow = rotateFlat(0, 1, node.yaw);
  return Math.max(node.style === "river" ? findRapids(ground, brinks, level, flow, spot) : 0, ...falls.map((fall) => findBoil(fall, spot)), ...ground.wheels.map((wheel) => findWake(wheel, level, flow, spot)));
}

/// Перед самим падінням вода гладка, хоч дно під нею й уривається.
function findRapids(ground: Ground, brinks: readonly WaterNode[], level: number, flow: Spot, { x, z }: Spot): number {
  const under = ground.findHeight(x, z);
  if (under === null || under > level || brinks.some((fall) => findPull(fall, { x, z }) > 0.4)) return 0;
  return Math.min(0.8, Math.max(0, Math.abs((ground.findHeight(x + flow.x, z + flow.z) ?? under) - under) - 0.35) * 0.4);
}

/// Де падає водоспад, плесо кипить і біліє, далі заспокоюється.
function findBoil(fall: WaterNode, spot: Spot): number {
  const local = rotateFlat(spot.x - fall.at[0] / 1000, spot.z - fall.at[2] / 1000, -fall.yaw);
  const [aside, ahead] = [Math.max(0, Math.abs(local.x) - fall.size[0] / 2000), local.z - FALL_REACH];
  return Math.exp(-((aside / 0.9) ** 2)) * (ahead < 0 ? Math.exp(-((ahead / 1.4) ** 2)) : Math.exp(-ahead / 4.5) * 0.88);
}

/// Колесо збиває воду під собою, і піна сходить за течією, розходячись і рідшаючи.
function findWake(wheel: PropNode, level: number, flow: Spot, spot: Spot): number {
  const bottom = wheel.at[1] / 1000;
  if (level < bottom || level > bottom + WHEEL_TALL * wheel.scale) return 0;
  const [x, z] = [spot.x - wheel.at[0] / 1000, spot.z - wheel.at[2] / 1000];
  const [along, aside] = [x * flow.x + z * flow.z, x * flow.z - z * flow.x];
  const wide = 0.75 + Math.max(0, along) * 0.13;
  return 0.86 * Math.exp(-((aside / wide) ** 2)) * (along < 0 ? Math.exp(-((along / 1.1) ** 2)) : Math.exp(-along / 7));
}

/// Перед порогом вода розганяється: 0 — спокійна течія, 1 — сама крайка.
function findPull(fall: WaterNode, spot: Spot): number {
  const local = rotateFlat(spot.x - fall.at[0] / 1000, spot.z - fall.at[2] / 1000, -fall.yaw);
  return Math.abs(local.x) > fall.size[0] / 2000 + 1 ? 0 : Math.min(1, Math.max(0, 1 + local.z / 7));
}

function writeGeometry({ columns, rows, x, z }: Grid, stream: Float32Array, bank: Float32Array): BufferGeometry {
  const position = new Float32Array(x.length * 3);
  const normal = new Float32Array(x.length * 3);
  for (let at = 0; at < x.length; at += 1) {
    position.set([x[at], 0, z[at]], at * 3);
    normal[at * 3 + 1] = 1;
  }
  const index: number[] = [];
  for (let row = 1; row < rows; row += 1)
    for (let column = 1; column < columns; column += 1) {
      const here = row * columns + column;
      if (![here, here - 1, here - columns, here - columns - 1].some((corner) => bank[corner] > 0)) continue;
      index.push(here, here - columns - 1, here - 1, here, here - columns, here - columns - 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("stream", new BufferAttribute(stream, 4));
  geometry.setAttribute("bank", new BufferAttribute(bank, 1));
  geometry.setIndex(index);
  return geometry;
}
