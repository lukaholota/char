import { BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute } from "three";
import type { Steps } from "@/rules/world3d/movement/steps";
import type { PropNode, WaterNode } from "@/rules/world3d/nodes";
import { SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { BENDS, findRim, placeFar } from "./far-river";
import type { FallPlan, Jet } from "./water-fall";
import { bakeHorizon, HORIZON_WAYS } from "./water-horizon";
import type { Obstacle } from "./water-stones";

const BEYOND = BENDS.map(([far]) => far);
const MARSH_BEYOND = [4];
const FINEST = 0.3;
const MOST_CELLS = 12_000;
const WHEEL_TALL = 5.2;
/// Де вода переходить у струмені, відлік від осі водоспаду; BEND — за скільки метрів до цього вона нахиляється.
const LIP_END = -1.4;
const BEND = 0.5;
/// Дно, що пішло вниз на стільки проти русла вище за течією, — уже поріг.
const LIP_DROP = 0.35;
const AROUND_STONE = 3;
/// Менший камінь вода обтікає без піни.
const BREAKS_WATER = 0.2;
const UPSTREAM = 3;
/// За скільки метрів до порога вода починає розганятися й на скільки разів пришвидшується.
const PULL_REACH = 7;
const RUSH = 1.7;
const SWIM_METERS = SWIM_DEPTH_MM / 1000;
const SPREAD = 1.6;

export type WaterPlace = { node: WaterNode; ground: Ground; speed: number; falls: readonly FallPlan[]; brinks: readonly FallPlan[]; obstacles: readonly Obstacle[]; isLight?: boolean };
type Grid = { columns: number; rows: number; x: Float32Array; z: Float32Array; lines: number[]; depth: Float32Array; sag: Float32Array; lip: Float32Array };

/// Сітка у власних осях води: z — уздовж течії. stream — швидкість, глибина й збурення; bank — метри до берега; lane — смуга течії, секунди шляху нею й розмита глибина для позначки плавання.
export function* buildWaterSurface(place: WaterPlace): Steps<BufferGeometry> {
  const grid = yield* layGrid(place);
  const bank = yield* measureBank(grid);
  const near = place.obstacles.filter((obstacle) => isOver(place.node, obstacle));
  const wayBank = yield* goAround(place.node, grid, bank, near);
  const wake = place.node.style === "river" ? yield* breakBehind(place.node, grid, bank, near) : null;
  const mark = yield* spreadDepth(grid, place.node);
  cutAtLip(grid, bank);
  const stream = new Float32Array(grid.x.length * 4);
  const lane = new Float32Array(grid.x.length * 3);
  const races = place.brinks.map(planRace);
  for (let index = 0; index < grid.x.length; index += 1) {
    if (index % grid.columns === 0) yield;
    const first = index - (index % grid.columns);
    /// Смуга течії петляє разом із руслом: впоперек рахуємо від його середини, уздовж — за рівними рядами.
    const [across, along] = [grid.x[index] - (grid.x[first] + grid.x[first + grid.columns - 1]) / 2, grid.lines[first / grid.columns]];
    const spot = findSpot(place.node, grid.x[index], grid.z[index]);
    const { pull, aside, drift } = races.map((race) => followRace(race, spot)).reduce((most, one) => (one.pull > most.pull ? one : most), CALM);
    const speed = place.speed * (1 + RUSH * pull);
    const [flowX, flowZ] = steerFlow(grid, wayBank, index, speed);
    lane.set([across + aside, (along - PULL_REACH * pull + (PULL_REACH / RUSH) * Math.log(1 + RUSH * pull)) / place.speed, mark[index]], index * 3);
    stream.set([flowX + drift * speed, flowZ, grid.depth[index], Math.max(wake?.[index] ?? 0, findChurn(place, spot)) * Math.min(1, Math.max(0, grid.lip[index] / 1.2 - 0.2))], index * 4);
  }
  const horizon = yield* bakeHorizon({ ...grid, step: place.node.size[0] / 1000 / (grid.columns - 1), findSpot: (index) => findSpot(place.node, grid.x[index], grid.z[index]), isDrawn: (index) => isDrawn(grid.columns, bank, index) }, place.node.at[1] / 1000, place.ground);
  return writeGeometry(grid, stream, bank, lane, horizon);
}

/// Біля краю карти вода тягнеться далі, у туман, а болото одразу міліє.
function* layGrid({ node, ground, brinks, isLight }: WaterPlace): Steps<Grid> {
  const [width, length, level] = [node.size[0] / 1000, node.size[2] / 1000, node.at[1] / 1000];
  const step = Math.max(FINEST, Math.sqrt((width * length) / MOST_CELLS)) * (isLight ? 1.6 : 1);
  const columns = Math.max(2, Math.ceil(width / step)) + 1;
  const steps = Math.max(2, Math.ceil(length / step));
  /// Річка могла й сама зайти за край: там вона вже йде долиною далини, а не прямо.
  const trim = (z: number) => {
    const { x, z: depth } = findSpot(node, 0, z);
    return ground.edge ? z - Math.sign(z) * findRim(ground.edge, x, depth).far : z;
  };
  const [start, end] = [trim(-length / 2), trim(length / 2)];
  const lines = Array.from({ length: steps + 1 }, (_, index) => (index / steps - 0.5) * (end - start) + (start + end) / 2);
  const isMarsh = node.style === "marsh";
  const reach = isMarsh ? MARSH_BEYOND : BEYOND;
  if (isAtEdge(ground, findSpot(node, 0, start))) lines.unshift(...reach.map((far) => start - far).reverse());
  if (isAtEdge(ground, findSpot(node, 0, end))) lines.push(...reach.map((far) => end + far));
  const count = columns * lines.length;
  const grid: Grid = { columns, rows: lines.length, x: new Float32Array(count), z: new Float32Array(count), lines, depth: new Float32Array(count), sag: new Float32Array(count), lip: new Float32Array(count) };
  for (let index = 0; index < count; index += 1) {
    if (index % columns === 0) yield;
    const [share, line] = [(index % columns) / (columns - 1) - 0.5, lines[Math.floor(index / columns)]];
    const far = Math.max(0, start - line, line - end);
    const [x, z] = far ? placeBeyond(node, ground, findSpot(node, share * width, line < start ? start : end), far) : [share * width, line];
    const spot = findSpot(node, x, z);
    const under = far ? null : ground.findHeight(spot.x, spot.z);
    grid.x[index] = x;
    grid.z[index] = z;
    grid.depth[index] = under === null ? (isMarsh ? -0.1 : 1.2 * (1 - Math.abs(share) * 2)) : level - under;
    const left = Math.min(...brinks.map(({ node: fall }) => findLipRoom(fall, ground, level, spot)));
    grid.lip[index] = left;
    if (left < BEND) grid.sag[index] = (BEND - Math.max(-BEND, left)) ** 2 * 1.1;
  }
  return grid;
}

/// Вода за краєм іде тією самою долиною, що й далина: від крайнього ряду туди ж, куди розходиться земля.
function placeBeyond(node: WaterNode, ground: Ground, end: Spot, far: number): [number, number] {
  const rim = findRim(ground.edge!, end.x, end.z);
  const spot = placeFar(ground.edge!, rim.x, rim.z, far);
  const local = rotateFlat(spot.x - node.at[0] / 1000, spot.z - node.at[2] / 1000, -node.yaw);
  return [local.x, local.z];
}

/// Ставок може йти в глибину сходинкою на одну клітинку. Позначка плавання лежить по глибині, усередненій довкола: межа не різка, а її середина лишається на місці.
function* spreadDepth({ columns, rows, x, z, depth }: Grid, { style }: WaterNode): Steps<Float32Array> {
  if (style !== "still") return depth;
  let spread = depth.map((value) => Math.min(2 * SWIM_METERS, Math.max(0, value)));
  for (const [line, stride] of [[x, 1], [z, columns]] as const) {
    const from = spread;
    spread = new Float32Array(from.length);
    for (let index = 0; index < from.length; index += 1) {
      if (index % columns === 0) yield;
      const at = stride === 1 ? index % columns : Math.floor(index / columns);
      const last = (stride === 1 ? columns : rows) - 1;
      let [sum, weights] = [0, 0];
      for (const way of [-1, 1])
        for (let step = way < 0 ? 0 : 1; at + way * step >= 0 && at + way * step <= last; step += 1) {
          const other = index + way * step * stride;
          const weight = 1 - Math.abs(line[other] - line[index]) / SPREAD;
          if (weight <= 0) break;
          sum += from[other] * weight;
          weights += weight;
        }
      spread[index] = sum / weights;
    }
  }
  return spread;
}

/// Поріг — не берег: вода лишається густою до самої крайки, тож відстань до суші рахується раніше за зріз.
function cutAtLip({ depth, lip }: Grid, bank: Float32Array) {
  for (let index = 0; index < depth.length; index += 1) {
    depth[index] = Math.min(depth[index], lip[index] * 5);
    if (lip[index] < -2 * FINEST) bank[index] = 0;
  }
}

type Spot = { x: number; z: number };

/// Скільки метрів води лишилося до порога. За ним поверхня не висить у повітрі: далі вже струмені.
function findLipRoom(fall: WaterNode, ground: Ground, level: number, spot: Spot): number {
  const local = rotateFlat(spot.x - fall.at[0] / 1000, spot.z - fall.at[2] / 1000, -fall.yaw);
  if (Math.abs(local.x) > fall.size[0] / 2000 + 3) return Infinity;
  const room = LIP_END - local.z + findNoise(spot.x, spot.z, 0.9) * 0.18;
  if (room > UPSTREAM) return room;
  const before = rotateFlat(0, -UPSTREAM, fall.yaw);
  const [bed, under] = [ground.findHeight(spot.x + before.x, spot.z + before.z), ground.findHeight(spot.x, spot.z)];
  return bed === null || under === null ? room : Math.min(room, (LIP_DROP - Math.min(bed, level - 0.5) + under) / 0.4);
}

function findSpot(node: WaterNode, x: number, z: number): Spot {
  const flat = rotateFlat(x, z, node.yaw);
  return { x: node.at[0] / 1000 + flat.x, z: node.at[2] / 1000 + flat.z };
}

function isAtEdge({ edge }: Ground, { x, z }: Spot): boolean {
  return !!edge && (x < edge.minX + 1 || x > edge.maxX - 1 || z < edge.minZ + 1 || z > edge.maxZ - 1);
}

const AHEAD = [[1, 0], [0, 1], [1, 1], [-1, 1]];
const AROUND = [...AHEAD, [-1, 0], [-1, -1], [0, -1], [1, -1]];

/// Відстань до суші від самої ватерлінії, а не від вузла сітки: край виходить плавний, без сходинок.
function* measureBank({ columns, rows, x, z, depth }: Grid): Steps<Float32Array> {
  const bank = Float32Array.from(depth, (value) => (value > 0 ? 40 : 0));
  const relax = (index: number, column: number, row: number, across: number, along: number) => {
    if (column + across < 0 || column + across >= columns || row + along < 0 || row + along >= rows || depth[index] <= 0) return;
    const other = index + along * columns + across;
    const far = Math.hypot(x[other] - x[index], z[other] - z[index]);
    bank[index] = Math.min(bank[index], depth[other] <= 0 ? (far * depth[index]) / (depth[index] - depth[other]) : bank[other] + far);
  };
  for (let row = 0; row < rows; row += 1, yield) for (let column = 0; column < columns; column += 1) for (const [across, along] of AROUND) relax(row * columns + column, column, row, across, along);
  for (let row = rows - 1; row >= 0; row -= 1, yield) for (let column = columns - 1; column >= 0; column -= 1) for (const [across, along] of AHEAD) relax(row * columns + column, column, row, across, along);
  return bank;
}

/// Для течії камінь у воді — такий самий берег. Прозорість мілини рахується без нього, інакше довкола каменя темніла б діра.
function* goAround(node: WaterNode, { columns, x, z }: Grid, shore: Float32Array, obstacles: readonly Obstacle[]): Steps<Float32Array> {
  const bank = shore.slice();
  for (const obstacle of obstacles) {
    const middle = rotateFlat(obstacle.x - node.at[0] / 1000, obstacle.z - node.at[2] / 1000, -node.yaw);
    for (let index = 0; index < bank.length; index += 1) {
      const byZ = z[index] - middle.z;
      if (Math.abs(byZ) >= AROUND_STONE) { index += columns - 1; continue; }
      const byX = x[index] - middle.x;
      if (bank[index] > 0.03 && Math.abs(byX) < AROUND_STONE) bank[index] = Math.min(bank[index], Math.max(0.03, Math.hypot(byX, byZ) - obstacle.reach));
    }
  }
  return bank;
}

/// Вода ламається об камінь: вузька смужка спереду й клапоть піни позаду, що розходиться й рідшає. Біля берега течія заслабка для піни.
export function* breakBehind(node: WaterNode, { columns, x, z }: Pick<Grid, "columns" | "x" | "z">, bank: Float32Array, obstacles: readonly Obstacle[]): Steps<Float32Array> {
  const wake = new Float32Array(bank.length);
  for (const { x: atX, z: atZ, reach } of obstacles) {
    if (reach < BREAKS_WATER) continue;
    const middle = rotateFlat(atX - node.at[0] / 1000, atZ - node.at[2] / 1000, -node.yaw);
    const tail = reach + 0.8 + 2.2 * reach;
    for (let index = 0; index < wake.length; index += 1) {
      const along = z[index] - middle.z;
      if (along < -reach - 0.5 || along > tail) { index += columns - 1; continue; }
      const aside = Math.abs(x[index] - middle.x);
      const spread = reach * 0.85 + Math.max(0, along) * 0.2;
      if (aside > spread * 2.5) continue;
      const force = along < 0 ? 0.45 * Math.exp(-((Math.max(0, Math.hypot(aside, along) - reach) / 0.2) ** 2)) : 0.65 * Math.exp(-((aside / spread) ** 2)) * (1 - along / tail);
      wake[index] = Math.max(wake[index], force * Math.min(1, bank[index] / 0.9));
    }
    yield;
  }
  return wake;
}

function isOver({ at, size, yaw }: WaterNode, { x, z }: Obstacle): boolean {
  const local = rotateFlat(x - at[0] / 1000, z - at[2] / 1000, -yaw);
  return Math.abs(local.x) < size[0] / 2000 + 1 && Math.abs(local.z) < size[2] / 2000 + 1;
}

/// Біля берега течія слабне й повертає вздовж нього.
function steerFlow({ columns, x, z }: Grid, bank: Float32Array, index: number, speed: number): [number, number] {
  const slope = (from: number, to: number, line: Float32Array) => (bank[to] === undefined || bank[from] === undefined ? 0 : (bank[to] - bank[from]) / (line[to] - line[from]));
  const column = index % columns;
  const [awayX, awayZ] = [slope(column ? index - 1 : index, column < columns - 1 ? index + 1 : index, x), slope(index - columns, index + columns, z)];
  const far = Math.min(1, bank[index] / 1.6);
  const into = Math.min(0, awayZ * speed) * (1 - far);
  const slowed = 0.25 + 0.75 * far;
  return [-awayX * into * slowed, (speed - awayZ * into) * slowed];
}

function findChurn({ node, ground, falls, brinks }: WaterPlace, spot: Spot): number {
  const level = node.at[1] / 1000;
  const flow = rotateFlat(0, 1, node.yaw);
  return Math.max(node.style === "river" ? findRapids(ground, brinks, level, flow, spot) : 0, ...falls.flatMap(({ node: fall, jets }) => jets.map((jet) => findBoil(fall, jet, spot))), ...ground.wheels.map((wheel) => findWake(wheel, level, flow, spot)));
}

/// Перед самим падінням вода гладка, хоч дно під нею й уривається.
function findRapids(ground: Ground, brinks: readonly FallPlan[], level: number, flow: Spot, { x, z }: Spot): number {
  const under = ground.findHeight(x, z);
  if (under === null || under > level || brinks.some(({ node }) => findPull(node, { x, z }) > 0.4)) return 0;
  return Math.min(0.8, Math.max(0, Math.abs((ground.findHeight(x + flow.x, z + flow.z) ?? under) - under) - 0.35) * 0.4);
}

/// Плесо кипить лише там, де бʼє струмінь: позаду нього вода темна, а вниз за течією піна рідшає з першого ж метра.
function findBoil(fall: WaterNode, { foot, power }: Jet, spot: Spot): number {
  const local = rotateFlat(spot.x - fall.at[0] / 1000, spot.z - fall.at[2] / 1000, -fall.yaw);
  const ahead = local.z - foot.z;
  const aside = Math.max(0, Math.abs(local.x - foot.x) - foot.wide * 0.45) / (0.35 + Math.max(0, ahead) * 0.12);
  return Math.exp(-(aside ** 2)) * (ahead < 0 ? Math.exp(-((ahead / 0.3) ** 2)) : 1 - Math.min(1, ahead / (2.5 + 3 * power)));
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
  return Math.abs(local.x) > fall.size[0] / 2000 + 1 ? 0 : Math.min(1, Math.max(0, 1 + local.z / PULL_REACH));
}

type Race = { fall: WaterNode; half: number; mouths: { from: number; to: number; edge: number }[] };
type Ride = { pull: number; aside: number; drift: number };
const CALM: Ride = { pull: 0, aside: 0, drift: 0 };

/// Кожен струмінь збирає воду зі своєї смуги річки; edge — де починається смуга наступного.
function planRace({ node, jets }: FallPlan): Race {
  const half = node.size[0] / 2000 + 3;
  const tops = jets.map(({ path }) => ({ from: path[0].x - path[0].wide / 2, to: path[0].x + path[0].wide / 2 })).sort((left, right) => left.from - right.from);
  return { fall: node, half, mouths: tops.map((mouth, index) => ({ ...mouth, edge: tops[index + 1] ? (mouth.to + tops[index + 1].from) / 2 : half })) };
}

/// Звідки в річці прийшла вода цієї точки: смуги течії сходяться до струменів, і швидкість повертає разом із ними.
function followRace({ fall, half, mouths }: Race, spot: Spot): Ride {
  const pull = findPull(fall, spot);
  if (!pull) return CALM;
  const { x } = rotateFlat(spot.x - fall.at[0] / 1000, spot.z - fall.at[2] / 1000, -fall.yaw);
  const squeeze = (from: number) => {
    const index = Math.max(0, mouths.findIndex(({ edge }) => from <= edge));
    const start = index ? mouths[index - 1].edge : -half;
    return mouths[index].from + ((from - start) / (mouths[index].edge - start)) * (mouths[index].to - mouths[index].from);
  };
  const share = pull ** 2;
  let [low, high] = [-half, half];
  for (let step = 0; step < 14; step += 1) {
    const middle = (low + high) / 2;
    if ((1 - share) * middle + share * squeeze(middle) < x) low = middle; else high = middle;
  }
  return { pull, aside: low - x, drift: Math.min(1, Math.max(-1, ((squeeze(low) - low) * 2 * pull) / PULL_REACH)) };
}

/// Трикутник малюється, щойно хоч один його кут у воді, тож крайня суха вершина теж потрібна.
function isDrawn(columns: number, bank: Float32Array, index: number): boolean {
  return bank[index] > 0 || AROUND.some(([across, along]) => bank[index + along * columns + across] > 0);
}

function writeGeometry({ columns, rows, x, z, sag }: Grid, stream: Float32Array, bank: Float32Array, lane: Float32Array, horizon: Uint8Array): BufferGeometry {
  const position = new Float32Array(x.length * 3);
  const normal = new Float32Array(x.length * 3);
  for (let at = 0; at < x.length; at += 1) {
    position.set([x[at], -sag[at], z[at]], at * 3);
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
  geometry.setAttribute("lane", new BufferAttribute(lane, 3));
  const land = new InterleavedBuffer(horizon, HORIZON_WAYS);
  geometry.setAttribute("landA", new InterleavedBufferAttribute(land, 4, 0, true));
  geometry.setAttribute("landB", new InterleavedBufferAttribute(land, 4, 4, true));
  geometry.setIndex(index);
  return geometry;
}
