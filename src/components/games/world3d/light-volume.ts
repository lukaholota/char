import { ClampToEdgeWrapping, Data3DTexture, LinearFilter, RGBAFormat, RGFormat, UnsignedByteType, Vector3 } from "three";
import { isLightOn, type LightNode, type RoofNode, type TerrainNode, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { BLOCKS_SIGHT, buildNodeSolids, findHalfX, findTerrainHeight, type Solid } from "@/rules/world3d/solids";
import { rotateFlat } from "@/rules/world3d/units";
import { readShape } from "./draw-vault";
import { findLampStrength } from "./exposure";
import { pickWallLayers, WALL_LAYERS, type FindClear } from "./lamp-choice";
import { LAMP_SPREAD } from "./lamps";
import { hexTint } from "./mesh-writer";

const CELL = 0.5;
const SKY_FULL = 255;
const SKY_STEP = 17;
const HEADROOM = 5;
/// Товщина каменя над стелею: два метри не пропустять світла між сусідніми склепіннями різної висоти.
const VAULT_CELLS = 4;


export type WorldBounds = { min: Vector3; max: Vector3 };
/// rgb — відбите світло ліхтарів, a — скільки неба бачить точка. occlusion: r — тінь у кутках, gba — яку частку світла ліхтарів свого шару заступають стіни (лише там, де в ліхтарів немає тіней).
export type LightVolume = { light: Data3DTexture; occlusion: Data3DTexture; min: Vector3; size: Vector3; readSky: (x: number, y: number, z: number) => number; readFlameSky: (flame: Vector3) => number; readGlow: (x: number, y: number, z: number) => number; findClear: FindClear; dispose: () => void };

export type Grid = { nx: number; ny: number; nz: number; min: Vector3; solid: Uint8Array };

/// Небо й відблиски розтікаються по клітинках, тож у зал заходить світло лише крізь вікна та двері.
export function buildLightVolume(nodes: readonly WorldNode[], runtime: WorldRuntime, bounds: WorldBounds, { isUnderground, daylight, hasLampShadows }: { isUnderground: boolean; daylight: number; hasLampShadows: boolean }): LightVolume {
  const grid = buildGrid(nodes, runtime, bounds);
  const sky = spreadSky(grid, isUnderground);
  const lights = nodes.filter((node): node is LightNode => node.kind === "light" && isLightOn(node, runtime));
  const lamps = spreadLamps(grid, lights);
  for (let index = 0; index < sky.length; index += 1) if (sky[index]) for (let channel = 0; channel < 3; channel += 1) lamps[index * 3 + channel] *= findLampStrength(daylight, sky[index] / SKY_FULL);
  const light = packLight(grid, sky, lamps);
  const size = new Vector3(grid.nx, grid.ny, grid.nz).multiplyScalar(CELL);
  const textures = [createTexture(grid, light, RGBAFormat), createTexture(grid, packOcclusion(grid, hasLampShadows ? [] : findHiddenLight(grid, lights, pickWallLayers(nodes.filter((node) => node.kind === "light")))), hasLampShadows ? RGFormat : RGBAFormat)];
  const findCell = (x: number, y: number, z: number) => {
    const [ix, iy, iz] = [Math.floor((x - grid.min.x) / CELL), Math.floor((y - grid.min.y) / CELL), Math.floor((z - grid.min.z) / CELL)];
    return ix < 0 || iy < 0 || iz < 0 || ix >= grid.nx || iy >= grid.ny || iz >= grid.nz ? -1 : (iz * grid.ny + iy) * grid.nx + ix;
  };
  const readSky = (x: number, y: number, z: number) => {
    const cell = findCell(x, y, z);
    return cell < 0 ? 1 : sky[cell] / SKY_FULL;
  };
  /// Горно в сітці — суцільна брила: небо беремо з клітинки, з якої його вогонь світить, інакше опівдні він горів би, мов у льосі.
  const readFlameSky = ({ x, y, z }: Vector3) => {
    const flame = findFlameCell(grid, { at: [x * 1000, y * 1000, z * 1000] });
    return flame ? sky[(flame[2] * grid.ny + flame[1]) * grid.nx + flame[0]] / SKY_FULL : readSky(x, y, z);
  };
  const readGlow = (x: number, y: number, z: number) => {
    const cell = findCell(x, y, z);
    return cell < 0 ? 0 : Math.max(lamps[cell * 3], lamps[cell * 3 + 1], lamps[cell * 3 + 2]);
  };
  return { light: textures[0], occlusion: textures[1], min: grid.min, size, readSky, readFlameSky, readGlow, findClear: (from, to) => { const start = leaveWall(grid, from); return findClear(grid, start, start.clone().sub(from).add(to)); }, dispose: () => textures.forEach((texture) => texture.dispose()) };
}

export function buildGrid(nodes: readonly WorldNode[], runtime: WorldRuntime, bounds: WorldBounds): Grid {
  const min = new Vector3(Math.floor(bounds.min.x), Math.floor(bounds.min.y) - 1, Math.floor(bounds.min.z));
  const count = (from: number, to: number, spare: number, limit: number) => Math.min(limit, Math.max(2, Math.ceil((to - from + spare) / CELL)));
  const grid: Grid = { nx: count(min.x, bounds.max.x, 1, 400), ny: count(min.y, bounds.max.y, HEADROOM, 120), nz: count(min.z, bounds.max.z, 1, 400), min, solid: new Uint8Array(0) };
  grid.solid = new Uint8Array(grid.nx * grid.ny * grid.nz);
  fillGround(grid, nodes);
  for (const node of nodes)
    if (node.kind === "roof" && node.shape === "vault") fillVault(grid, node);
    // Колесо млина в правилах — суцільна коробка, а світло проходить між лопатями.
    else if (node.kind !== "prop" || node.model !== "millWheel") for (const solid of buildNodeSolids(node, runtime)) if (solid.blocks & BLOCKS_SIGHT) fillSolid(grid, solid);
  return grid;
}

/// Вогонь на стіні починає шлях із твердої клітинки: до першої вільної вона не рахується.
export function findClear(grid: Grid, from: Vector3, to: Vector3): number {
  const { nx, ny, nz, min, solid } = grid;
  const length = from.distanceTo(to);
  const steps = Math.ceil((length / CELL) * 2);
  let isOut = false;
  for (let step = 0; step <= steps; step += 1) {
    const share = step / Math.max(1, steps);
    const [x, y, z] = [Math.floor((from.x + (to.x - from.x) * share - min.x) / CELL), Math.floor((from.y + (to.y - from.y) * share - min.y) / CELL), Math.floor((from.z + (to.z - from.z) * share - min.z) / CELL)];
    const isSolid = x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && solid[(z * ny + y) * nx + x] === 1;
    if (isSolid && isOut) return Math.max(0, (step - 1) / steps) * length;
    isOut ||= !isSolid;
  }
  return length;
}

function fillGround(grid: Grid, nodes: readonly WorldNode[]) {
  const terrains = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const cuts = nodes.filter((node) => node.kind === "cut");
  for (let z = 0; z < grid.nz; z += 1)
    for (let x = 0; x < grid.nx; x += 1) {
      const [worldX, worldZ] = [(grid.min.x + (x + 0.5) * CELL) * 1000, (grid.min.z + (z + 0.5) * CELL) * 1000];
      const terrain = terrains.find((node) => findTerrainHeight(node, worldX, worldZ) !== null);
      if (!terrain) continue;
      const top = Math.min(grid.ny, Math.floor(((findTerrainHeight(terrain, worldX, worldZ) ?? 0) / 1000 - grid.min.y) / CELL + 0.35));
      const cut = cuts.find((node) => {
        const local = rotateFlat(worldX - node.at[0], worldZ - node.at[2], -node.yaw);
        return node.kind === "cut" && Math.abs(local.x) < node.size[0] / 2 && Math.abs(local.z) < node.size[2] / 2;
      });
      for (let y = 0; y < top; y += 1) {
        const height = (grid.min.y + (y + 0.5) * CELL) * 1000;
        if (cut?.kind === "cut" && height > cut.at[1] && height < cut.at[1] + cut.size[1]) continue;
        grid.solid[(z * grid.ny + y) * grid.nx + x] = 1;
      }
    }
}

/// Плити склепіння з правил нижчі за намальовану стелю: вона опинялася б у камені й лишалася чорною.
function fillVault(grid: Grid, node: RoofNode) {
  const { width, depth, findCeiling } = readShape(node);
  const [centerX, bottom, centerZ] = node.at.map((value) => value / 1000);
  for (let z = 0; z < grid.nz; z += 1)
    for (let x = 0; x < grid.nx; x += 1) {
      const local = rotateFlat(grid.min.x + (x + 0.5) * CELL - centerX, grid.min.z + (z + 0.5) * CELL - centerZ, -node.yaw);
      if (Math.abs(local.x) > width / 2 || Math.abs(local.z) > depth / 2) continue;
      const from = Math.max(0, Math.round((bottom + findCeiling(local.x, local.z) - grid.min.y) / CELL));
      const to = Math.min(grid.ny, from + VAULT_CELLS);
      for (let y = from; y < to; y += 1) grid.solid[(z * grid.ny + y) * grid.nx + x] = 1;
    }
}

function fillSolid(grid: Grid, solid: Solid) {
  const spare = CELL * 520;
  const [halfX, halfZ] = [Math.max(solid.halfX, spare), Math.max(solid.halfZ, spare)];
  const reach = (solid.isRound ? halfX : Math.hypot(halfX, halfZ)) / 1000;
  const [centerX, centerZ] = [solid.at[0] / 1000, solid.at[2] / 1000];
  const clampIndex = (value: number, limit: number) => Math.max(0, Math.min(limit - 1, Math.floor(value / CELL)));
  const [x0, x1] = [clampIndex(centerX - reach - grid.min.x, grid.nx), clampIndex(centerX + reach - grid.min.x, grid.nx)];
  const [z0, z1] = [clampIndex(centerZ - reach - grid.min.z, grid.nz), clampIndex(centerZ + reach - grid.min.z, grid.nz)];
  for (let z = z0; z <= z1; z += 1)
    for (let x = x0; x <= x1; x += 1) {
      const local = rotateFlat((grid.min.x + (x + 0.5) * CELL - centerX) * 1000, (grid.min.z + (z + 0.5) * CELL - centerZ) * 1000, -solid.yaw);
      if (solid.isRound ? Math.hypot(local.x, local.z) > halfX : Math.abs(local.x) > Math.max(findHalfX(solid, local.z), spare) || Math.abs(local.z) > halfZ) continue;
      const share = (Math.max(-solid.halfZ, Math.min(solid.halfZ, local.z)) + solid.halfZ) / (2 * solid.halfZ);
      const bottom = solid.bottomBack + (solid.bottomFront - solid.bottomBack) * share;
      const top = solid.topBack + (solid.topFront - solid.topBack) * share;
      const middle = (bottom + top) / 2;
      const half = Math.max((top - bottom) / 2, spare);
      const y0 = clampIndex((middle - half) / 1000 - grid.min.y + CELL / 2, grid.ny);
      const y1 = clampIndex((middle + half) / 1000 - grid.min.y - CELL / 2, grid.ny);
      for (let y = y0; y <= y1; y += 1) grid.solid[(z * grid.ny + y) * grid.nx + x] = 1;
    }
}

function spreadSky(grid: Grid, isUnderground: boolean): Uint8Array {
  const { nx, ny, nz, solid } = grid;
  const sky = new Uint8Array(solid.length);
  if (isUnderground) return sky;
  const queue: number[] = [];
  for (let z = 0; z < nz; z += 1)
    for (let x = 0; x < nx; x += 1)
      for (let y = ny - 1; y >= 0; y -= 1) {
        const index = (z * ny + y) * nx + x;
        if (solid[index]) break;
        sky[index] = SKY_FULL;
        queue.push(index);
      }
  flood(grid, queue, (from, to) => {
    const next = sky[from] - SKY_STEP;
    if (next <= sky[to]) return false;
    sky[to] = next;
    return next > SKY_STEP;
  });
  return sky;
}

function flood({ nx, ny, nz, solid }: Grid, queue: number[], spread: (from: number, to: number) => boolean) {
  const layer = nx * ny;
  for (let head = 0; head < queue.length; head += 1) {
    const index = queue[head];
    const x = index % nx;
    const y = Math.floor(index / nx) % ny;
    const z = Math.floor(index / layer);
    if (x > 0 && !solid[index - 1] && spread(index, index - 1)) queue.push(index - 1);
    if (x < nx - 1 && !solid[index + 1] && spread(index, index + 1)) queue.push(index + 1);
    if (y > 0 && !solid[index - nx] && spread(index, index - nx)) queue.push(index - nx);
    if (y < ny - 1 && !solid[index + nx] && spread(index, index + nx)) queue.push(index + nx);
    if (z > 0 && !solid[index - layer] && spread(index, index - layer)) queue.push(index - layer);
    if (z < nz - 1 && !solid[index + layer] && spread(index, index + layer)) queue.push(index + layer);
  }
}

function spreadLamps(grid: Grid, lights: readonly LightNode[]): Float32Array {
  const lamps = new Float32Array(grid.solid.length * 3);
  for (const light of lights) {
    const flame = findFlameCell(grid, light);
    if (!flame) continue;
    const [x, y, z] = flame;
    const color = hexTint(light.color);
    const steps = Math.ceil(light.reach / 1000 / CELL);
    const start = (z * grid.ny + y) * grid.nx + x;
    const distance = new Map<number, number>([[start, 0]]);
    const queue = [start];
    flood(grid, queue, (from, to) => {
      const next = distance.get(from)! + 1;
      if (next >= steps || distance.has(to)) return false;
      distance.set(to, next);
      return true;
    });
    for (const [index, step] of distance) {
      const [dx, dy, dz] = [(index % grid.nx) - x, (Math.floor(index / grid.nx) % grid.ny) - y, Math.floor(index / (grid.nx * grid.ny)) - z];
      /// Обхід за кутом довший за пряму: так сусідня кімната темніша за ту, де стоїть ліхтар.
      const path = Math.max(Math.hypot(dx, dy, dz), step * 0.72);
      const power = (light.power / 100) * Math.max(0, 1 - path / steps) ** 2.4;
      for (let channel = 0; channel < 3; channel += 1) lamps[index * 3 + channel] += color[channel] * power;
    }
  }
  return lamps;
}

/// Смолоскип на стіні потрапляє в клітинку самої стіни: світить він з того боку, до якого ближчий.
export function findFlameCell(grid: Grid, light: Pick<LightNode, "at">): readonly [number, number, number] | null {
  const at = light.at.map((value, axis) => (value / 1000 - grid.min.getComponent(axis)) / CELL);
  const [x, y, z] = at.map(Math.floor);
  const isOpen = ([cx, cy, cz]: readonly number[]) => cx >= 0 && cy >= 0 && cz >= 0 && cx < grid.nx && cy < grid.ny && cz < grid.nz && !grid.solid[(cz * grid.ny + cy) * grid.nx + cx];
  const findGap = (cell: readonly number[]) => Math.hypot(...cell.map((value, axis) => value + 0.5 - at[axis]));
  const cells = [[x, y, z], [x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]] as const;
  if (isOpen(cells[0])) return cells[0];
  return cells.filter(isOpen).sort((a, b) => findGap(a) - findGap(b))[0] ?? null;
}

/// Люстра під стелею потрапляє в клітинку перекриття: звідти її промені виходили б і в кімнату поверхом вище.
function leaveWall(grid: Grid, flame: Vector3): Vector3 {
  const cell = findFlameCell(grid, { at: [flame.x * 1000, flame.y * 1000, flame.z * 1000] });
  if (!cell) return flame;
  const place = flame.clone().sub(grid.min).divideScalar(CELL);
  const [x, y, z] = place.toArray().map((value, axis) => (Math.floor(value) === cell[axis] ? value : cell[axis] + 0.5) * CELL);
  return new Vector3(x, y, z).add(grid.min);
}

const [UNSURE, OPEN, SHUT] = [0, 1, 2];

/// Ліхтар без тіні світив би крізь стіну: для кожної клітинки й шару ламп рахуємо, яку частку вогню довкола від неї заступлено.
export function findHiddenLight(grid: Grid, lights: readonly LightNode[], layers: ReadonlyMap<string, number>): Float32Array[] {
  const { nx, ny, nz, solid } = grid;
  const row = nx * ny;
  const shares = Array.from({ length: WALL_LAYERS }, () => ({ hidden: new Float32Array(solid.length), total: new Float32Array(solid.length) }));
  const [walls, fates] = [findWalls(grid), new Uint8Array(solid.length)];
  for (const light of lights) {
    const flame = findFlameCell(grid, light);
    if (!flame) continue;
    const { hidden, total } = shares[layers.get(light.id) ?? 0];
    const reach = (light.reach / 1000 / CELL) * LAMP_SPREAD;
    const powers = Array.from({ length: Math.ceil(reach * reach) }, (_, square) => light.power * (1 - Math.sqrt(square) / reach) ** 2.4);
    const [xs, ys, zs] = [nx, ny, nz].map((limit, axis) => listOutward(flame[axis], limit, reach));
    for (const z of zs)
      for (const y of ys)
        for (const x of xs) {
          const [aheadX, aheadY, aheadZ] = [x - flame[0], y - flame[1], z - flame[2]];
          const square = aheadX * aheadX + aheadY * aheadY + aheadZ * aheadZ;
          if (square >= powers.length) continue;
          const index = (z * ny + y) * nx + x;
          const fate = findFate(fates, walls, index, Math.sign(aheadX), Math.sign(aheadY) * nx, Math.sign(aheadZ) * row);
          fates[index] = fate;
          if (solid[index]) continue;
          const power = powers[square];
          total[index] += power;
          if (fate === SHUT || (fate === UNSURE && isWalledOff(grid, fates, flame, x, y, z))) hidden[index] += power;
        }
  }
  return shares.map(({ hidden, total }) => {
    for (let index = 0; index < hidden.length; index += 1) if (hidden[index]) hidden[index] /= total[index];
    return hidden;
  });
}

/// Стовпчик у клітинках товщий за справжній: під смолоскипом лягала б темна пляма на півтора метра.
function findWalls({ nx, ny, solid }: Grid): Uint8Array {
  const row = nx * ny;
  const sides = [1, -1, row, -row, row + 1, row - 1, 1 - row, -1 - row];
  return solid.map((isSolid, index) => (isSolid && sides.some((side) => solid[index + side]) ? 1 : 0));
}

function listOutward(from: number, limit: number, reach: number): number[] {
  const [first, last] = [Math.max(0, Math.ceil(from - reach)), Math.min(limit - 1, Math.floor(from + reach))];
  return [...Array.from({ length: last - from + 1 }, (_, step) => from + step), ...Array.from({ length: from - first }, (_, step) => from - 1 - step)];
}

/// Промінь від вогню йде лише в один бік кожної осі. Тому долю клітинки часто видно із сусідів, ближчих до вогню:
/// OPEN — між ними взагалі немає стін, SHUT — усі дороги вже перекрито, UNSURE — треба пройти промінь.
function findFate(fates: Uint8Array, walls: Uint8Array, index: number, stepX: number, stepY: number, stepZ: number): number {
  if (walls[index]) return SHUT;
  const [x, y, z] = [index - stepX, index - stepY, index - stepZ];
  fates[index] = OPEN;
  if (fates[x] === OPEN && fates[y] === OPEN && fates[z] === OPEN) return OPEN;
  fates[index] = SHUT;
  const isShut = fates[x] === SHUT && fates[y] === SHUT && fates[z] === SHUT && fates[x - stepY] === SHUT && fates[x - stepZ] === SHUT && fates[y - stepZ] === SHUT && fates[x - stepY - stepZ] === SHUT;
  return isShut ? SHUT : UNSURE;
}

/// Йдемо від клітинки до вогню: перша клітинка з відомою долею вирішує за решту променя.
function isWalledOff({ nx, ny }: Grid, fates: Uint8Array, [fromX, fromY, fromZ]: readonly [number, number, number], x: number, y: number, z: number): boolean {
  const steps = 2 * Math.max(Math.abs(x - fromX), Math.abs(y - fromY), Math.abs(z - fromZ));
  for (let step = steps - 1; step > 0; step -= 1) {
    const share = step / steps;
    const fate = fates[(Math.round(fromZ + (z - fromZ) * share) * ny + Math.round(fromY + (y - fromY) * share)) * nx + Math.round(fromX + (x - fromX) * share)];
    if (fate !== UNSURE) return fate === SHUT;
  }
  return false;
}

/// У стінах світла немає, але вибірка поруч зі стіною зачіпає її клітинку: беремо туди середнє сусідів.
function packLight(grid: Grid, sky: Uint8Array, lamps: Float32Array): Uint8Array {
  const { nx, ny, solid } = grid;
  const packed = new Uint8Array(solid.length * 4);
  const around = [-1, 1, -nx, nx, -nx * ny, nx * ny];
  for (let index = 0; index < solid.length; index += 1) {
    let [red, green, blue, open] = [lamps[index * 3], lamps[index * 3 + 1], lamps[index * 3 + 2], sky[index]];
    let count = 1;
    if (solid[index]) {
      count = 0;
      [red, green, blue, open] = [0, 0, 0, 0];
    }
    for (const step of around) {
      const near = index + step;
      if (near < 0 || near >= solid.length || solid[near]) continue;
      red += lamps[near * 3];
      green += lamps[near * 3 + 1];
      blue += lamps[near * 3 + 2];
      open += sky[near];
      count += 1;
    }
    if (!count) continue;
    /// Обрізаний окремо червоний біля вогню робив би світло зеленим, тож зайве знімаємо з усіх трьох разом.
    const full = Math.max(count, red, green, blue);
    packed[index * 4] = Math.sqrt(red / full) * 255;
    packed[index * 4 + 1] = Math.sqrt(green / full) * 255;
    packed[index * 4 + 2] = Math.sqrt(blue / full) * 255;
    packed[index * 4 + 3] = open / count;
  }
  return packed;
}

function packOcclusion({ nx, ny, solid }: Grid, layers: readonly Float32Array[]): Uint8Array {
  const blurred = Float32Array.from(solid);
  const scratch = new Float32Array(solid.length);
  let [source, target] = [blurred, scratch];
  for (const step of [1, nx, nx * ny]) {
    for (let index = 0; index < solid.length; index += 1) target[index] = (source[Math.max(0, index - step)] + source[index] + source[Math.min(solid.length - 1, index + step)]) / 3;
    [source, target] = [target, source];
  }
  const channels = layers.length ? 4 : 2;
  const packed = new Uint8Array(solid.length * channels);
  for (let index = 0; index < solid.length; index += 1) packed[index * channels] = source[index] * 255;
  const around = [0, -1, 1, -nx, nx, -nx * ny, nx * ny];
  layers.forEach((hidden, layer) => {
    for (let index = 0; index < solid.length; index += 1) {
      /// За муром погребу — сам ґрунт, і до нього не дійшла жодна тінь: без цього зовнішній бік муру світився б наскрізь.
      if (source[index] > 0.999) packed[index * channels + layer + 1] = 255;
      if (!hidden[index]) continue;
      for (const step of around) {
        const at = (index + step) * channels + layer + 1;
        if (packed[at] === 0) packed[at] = findOpenMean(solid, hidden, index + step, around) * 255;
      }
    }
  });
  return packed;
}

function findOpenMean(solid: Uint8Array, values: Float32Array, index: number, around: readonly number[]): number {
  let [sum, count] = [0, 0];
  for (const step of around) {
    const near = index + step;
    if (near < 0 || near >= solid.length || solid[near]) continue;
    sum += values[near];
    count += 1;
  }
  return count ? sum / count : 0;
}

function createTexture({ nx, ny, nz }: Grid, data: Uint8Array, format: typeof RGBAFormat | typeof RGFormat): Data3DTexture {
  const texture = new Data3DTexture(data as Uint8Array<ArrayBuffer>, nx, ny, nz);
  texture.format = format;
  texture.type = UnsignedByteType;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = ClampToEdgeWrapping;
  /// Після заливки обʼєм читає лише відеокарта, а на телефоні ця копія — тринадцять мегабайтів. Втрата GPU відкриває нову сцену з новим обʼємом.
  texture.onUpdate = () => { texture.image.data = null; };
  texture.needsUpdate = true;
  return texture;
}
