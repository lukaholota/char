import { Group, Matrix4, Mesh, Vector3, type BufferGeometry, type Material } from "three";
import { finishSteps, runSlice, type Steps } from "@/rules/world3d/movement/steps";
import { findHollowSpot, COVER, listHollowTiles, type HollowTile } from "@/rules/world3d/hollow";
import type { CutNode, TerrainNode, WorldNode } from "@/rules/world3d/nodes";
import { toRadians } from "@/rules/world3d/units";
import { buildTerrainGeometry, isTileTouched, layTerrainGeometry, readGround, type Ground } from "./build-terrain";
import { layFarWoods, layOutskirts } from "./build-outskirts";
import { layCaveWalls, listCaveBoxes } from "./draw-cave-walls";
import { isGroundCell, isRoofedCell, isCoveredSpot, isUnderHill, layCaveCeiling, layCaveFloor, listCaveCells, readCave, readInsideGround, type Cave } from "./draw-hollow";
import { buildCliffs, carveCliffs, hideCliffs, type CliffDetail, type Cliffs } from "./draw-cliffs";
import { hasRoof } from "./far-fields";
import { isSameField, layGroundMap, repaintGroundMap } from "./ground-map";
import { MeshWriter } from "./mesh-writer";
import { aimGround, type createShadowMaterials } from "./world-material";
import type { Edge } from "./yards";

const M = 0.001;
/// Рельєф вирізано клітинками, а яма рівна: земля заходить під край, щоб крізь щілину не світило небо.
const PIT_LIP = 0.6;
const PIT_PIECE = 0.5;
/// Брила слухається мосту трохи ширше за його настил.
const BRIDGE_REACH = 2.5;
const GROUND_KINDS: readonly WorldNode["kind"][] = ["terrain", "hollow", "cut", "water", "wall", "slab", "stairs", "block", "prop", "bridge"];
const FAR_KINDS: readonly WorldNode["kind"][] = ["terrain", "hollow", "cut", "water"];
const NO_CLIFFS: Cliffs = { geometry: null, blocks: new Map(), made: 0 };

export type WorldMaterials = { solid: Material; terrain: Material; shadows: ReturnType<typeof createShadowMaterials> };
type Tile = { node: TerrainNode; land: Mesh; cliffs: Cliffs; crust: Mesh | null; cave: Mesh | null; isCaveStale: boolean; hill: Hill | null };
/// Печера під горою однієї плитки: lid і ceiling ховаються, коли дивляться всередину.
type Hill = { cave: Cave; meshes: Mesh[]; lid: Mesh[]; isRough: boolean };
type Changes = { land: Edge[]; paint: Edge[] };

/// Земля світу. Сам рельєф міняється одразу й лише там, де правили; скелі, мапа ґрунту й далина довгі, тож ідуть кроками.
export class LandMesh {
  readonly root = new Group();
  ground: Ground = readGround([]);
  /// true — довгу частину доробляє advance між кадрами, а не сам show. Найперший показ однаково робить усе.
  isLate = false;
  private readonly terrain = new Group();
  private readonly pits = new Group();
  private readonly far = new Group();
  private readonly tiles = new Map<string, Tile>();
  private caves: CutNode[] = [];
  private hills: CutNode[] = [];
  private hollows: HollowTile[] = [];
  private inside: Ground | null = null;
  private isInside = false;
  private groundKey: readonly unknown[] = [];
  private farKey: readonly unknown[] = [];
  private farLand: BufferGeometry | null = null;
  private farBeyond = "";
  private isReady = true;
  /// Плитки кинули посеред складання: наступний показ кладе їх заново.
  private isHalfLaid = false;
  private work: Steps<void> | null = null;
  private opened: { of: Ground; open: Ground } | null = null;

  constructor(private readonly materials: WorldMaterials, private readonly isLight: boolean, private readonly cliffs: CliffDetail) {
    this.root.add(this.terrain, this.pits, this.far);
  }

  /// Земля просто неба: під склепінням ні осипу скель, ні трави. Доки земля та сама, обʼєкт теж той самий: за ним трава впізнає, чи рости наново.
  get open(): Ground {
    if (this.opened?.of !== this.ground) this.opened = { of: this.ground, open: { ...this.ground, cuts: [...this.ground.cuts, ...this.caves, ...this.hills] } };
    return this.opened.open;
  }

  get isBusy() { return this.work !== null; }

  /// Земля, по якій дивиться камера: ізсередини гори це підлога печери.
  get seen(): Ground { return this.isInside && this.inside ? this.inside : this.ground; }

  get hollowTiles(): readonly HollowTile[] { return this.hollows; }

  isUnderHill(at: readonly [number, number, number]): boolean { return isUnderHill(this.hollows, at); }

  /// Верх гори над печерою в цій точці (у метрах) або null, де печери під нею нема.
  findLidHeight(x: number, z: number): number | null { return findHollowSpot(this.hollows, x / M, z / M)?.cover === COVER.roofed ? this.ground.findHeight(x, z) : null; }

  /// true — вигляд змінився.
  showInside(isInside: boolean): boolean {
    if (isInside === this.isInside) return false;
    this.isInside = isInside;
    for (const { hill } of this.tiles.values()) hill?.lid.forEach((mesh) => { mesh.visible = !isInside; });
    return true;
  }

  /// Сама земля, без круч, печер і лісу.
  get lands(): Mesh[] { return [...[...this.tiles.values()].map(({ land }) => land), ...(this.farLand ? [this.far.children[0] as Mesh] : [])]; }

  /// isRough — посеред жесту редактора: наступний показ без нього все доробить.
  *show(nodes: readonly WorldNode[], isRough: boolean): Steps<void> {
    const groundKey = [hasRoof(nodes), ...nodes.filter((node) => GROUND_KINDS.includes(node.kind) || (node.kind === "roof" && node.shape === "vault"))];
    const isSame = isSameList(groundKey, this.groundKey);
    if (isSame && !this.isHalfLaid && (isRough || this.isReady || this.work)) return;
    this.groundKey = groundKey;
    this.isReady = false;
    this.work = null;
    if (!isSame || this.isHalfLaid) yield* this.showRelief(nodes, isRough);
    if (isRough) return;
    const work = this.layRest(nodes);
    if (this.isLate && this.ground.map) this.work = work;
    else yield* work;
  }

  /// true — щойно дороблено: тіні треба оновити.
  advance(limitMs: number): boolean {
    if (!this.work || !runSlice(this.work, limitMs)) return false;
    this.work = null;
    return true;
  }

  dispose() {
    this.work = null;
    [this.terrain, this.pits, this.far].forEach(clearGroup);
    this.ground.map?.texture.dispose();
  }

  private *showRelief(nodes: readonly WorldNode[], isRough: boolean): Steps<void> {
    if (this.isHalfLaid) this.dropTiles(() => true);
    this.isHalfLaid = true;
    const { ground: before, caves: cavesBefore, hills: hillsBefore } = this;
    this.ground = { ...readGround(nodes), map: before.map };
    this.caves = listCaveBoxes(nodes);
    this.hollows = listHollowTiles(nodes);
    const caves = new Map(this.hollows.map((tile) => [tile.terrain.id, readCave(tile)]));
    this.hills = [...caves.values()].flatMap((cave) => listCaveCells(cave));
    this.inside = readInsideGround(this.ground, this.hollows);
    const { terrains } = this.ground;
    const changes = listChanges(before, this.ground, [...cavesBefore, ...hillsBefore], [...this.caves, ...this.hills]);
    /// Стінки ями, якої вже нема, не чекають далини: гравець бачив би сховане місце ще кілька кадрів.
    if (this.pits.children.length && listMoved(before.cuts, this.ground.cuts).length) this.layPits();
    const alive = new Set(terrains.map(({ id }) => id));
    this.dropTiles((id) => !alive.has(id));
    for (const terrain of terrains) {
      const cave = caves.get(terrain.id);
      if (this.tiles.has(terrain.id)) this.reshapeTile(this.tiles.get(terrain.id)!, terrain, changes, cave);
      else { yield* this.addTile(terrain, cave); yield; }
      this.showHill(this.tiles.get(terrain.id)!, cave, isRough, listMoved(before.stairs, this.ground.stairs).length > 0);
    }
    this.isHalfLaid = false;
    if (isRough) this.showPaint(nodes, changes.paint);
  }

  private dropTiles(isDropped: (id: string) => boolean) {
    for (const [id, { land, crust, cave, hill }] of this.tiles) if (isDropped(id)) { [land, crust, cave, ...(hill?.meshes ?? [])].forEach(dropMesh); this.tiles.delete(id); }
  }

  private *addTile(node: TerrainNode, cave?: Cave): Steps<void> {
    const land = createMesh(this.materials, yield* layTerrainGeometry(node, this.ground, this.isLight, undefined, keepSolid(cave)), true);
    /// Рівна земля тіні майже не кидає: кручі поруч роблять це самі.
    land.castShadow = !this.isLight;
    this.terrain.add(land);
    this.tiles.set(node.id, { node, land, cliffs: NO_CLIFFS, crust: null, cave: null, isCaveStale: true, hill: null });
  }

  private reshapeTile(tile: Tile, node: TerrainNode, { land, paint }: Changes, cave?: Cave) {
    const isKept = isSameShape(tile.node, node);
    const [around, cell] = [land.filter((box) => isTileTouched(node, box)), node.cell * M];
    tile.node = node;
    const isCut = (seen: Edge) => land.some((box) => isOverlapping(seen, box));
    hideCliffs(tile.cliffs, isCut);
    for (const [key, { seen }] of tile.cliffs.blocks) if (paint.some((box) => isOverlapping(seen, box))) tile.cliffs.blocks.delete(key);
    if (land.some((box) => isTileTouched(node, growEdge(box, cell)))) {
      tile.isCaveStale = true;
      if (tile.cave) hideNear(tile.cave.geometry, land.map((box) => growEdge(box, cell)));
    }
    if (!around.length && isKept && tile.hill?.cave.cover === cave?.cover) return;
    const { geometry } = tile.land;
    tile.land.geometry = buildTerrainGeometry(node, this.ground, this.isLight, isKept ? { geometry, changes: around } : undefined, keepSolid(cave));
    geometry.dispose();
  }

  /// Під час жесту скельну шкіру стін не будуємо: вона найдовша, і пензель почав би відставати.
  private showHill(tile: Tile, cave: Cave | undefined, isRough: boolean, hasNewStairs: boolean) {
    const { hill } = tile;
    if (hill && cave && !hasNewStairs && hill.cave.terrain === cave.terrain && hill.cave.cover === cave.cover && (isRough || !hill.isRough)) return;
    hill?.meshes.forEach(dropMesh);
    tile.hill = cave ? this.layHill(cave, isRough) : null;
  }

  private layHill(cave: Cave, isRough: boolean): Hill {
    const inside = this.inside!;
    const { open, terrain } = cave;
    const lid = createMesh(this.materials, buildTerrainGeometry(terrain, this.ground, this.isLight, undefined, (column, row) => isRoofedCell(cave, column, row)), true);
    const walls = createMesh(this.materials, buildTerrainGeometry(open, inside, this.isLight, undefined, (column, row) => isGroundCell(cave, column, row)), true);
    const [floor, ceiling] = [layCaveFloor(cave), layCaveCeiling(cave)].map((geometry) => geometry && createMesh(this.materials, geometry));
    const skin = isRough ? null : finishSteps(layCaveWalls(inside, [{ ...terrain, at: open.at, heights: open.heights }], listCaveCells(cave), this.isLight));
    const crags = isRough ? null : this.layCrags(cave, COVER.roofed, this.ground, terrain);
    const gorge = isRough ? null : this.layCrags(cave, COVER.open, inside, { ...terrain, at: open.at, heights: open.heights });
    const meshes = [lid, walls, floor, ceiling, crags, gorge, skin && createMesh(this.materials, skin, true)].filter((mesh): mesh is Mesh => mesh !== null);
    const hidden = [lid, ...(ceiling ? [ceiling] : []), ...(crags ? [crags] : [])];
    hidden.forEach((mesh) => { mesh.visible = !this.isInside; });
    this.terrain.add(...meshes);
    return { cave, meshes, lid: hidden, isRough };
  }

  /// Брили лише над клітинками одного виду: склепіння ховається разом зі своїми, стіни відкритої виїмки — завжди на місці.
  private layCrags(cave: Cave, cover: number, ground: Ground, terrain: TerrainNode): Mesh | null {
    const others = listCaveCells(cave, (found) => found !== cover);
    const geometry = buildCliffs({ ...ground, cuts: [...this.ground.cuts, ...this.caves, ...others] }, [terrain], this.cliffs, (x, z) => isCoveredSpot(cave, x, z, cover));
    return geometry && createMesh(this.materials, geometry, true);
  }

  private showPaint(nodes: readonly WorldNode[], changed: readonly Edge[]) {
    const { map, edge } = this.ground;
    if (!map || !edge || !changed.length || !isSameField(map, edge)) return;
    this.takeMap(repaintGroundMap(map, this.ground, nodes, joinEdges(changed)));
  }

  private takeMap(map: Ground["map"]) {
    const { map: before } = this.ground;
    this.ground = { ...this.ground, map };
    if (map) aimGround(this.materials.terrain, map);
    before?.texture.dispose();
  }

  private *layRest(nodes: readonly WorldNode[]): Steps<void> {
    this.takeMap(yield* layGroundMap(this.ground, nodes));
    const { open } = this;
    for (const tile of this.tiles.values()) yield* this.laySkins(tile, open);
    yield* this.layFar(nodes);
    this.isReady = true;
  }

  private *laySkins(tile: Tile, open: Ground): Steps<void> {
    const cliffs = yield* carveCliffs(open, [tile.node], this.cliffs, tile.cliffs);
    if (cliffs !== tile.cliffs) { tile.crust = this.swapSkin(tile.crust, cliffs.geometry); tile.cliffs = cliffs; }
    if (!tile.isCaveStale) return;
    yield;
    tile.cave = this.swapSkin(tile.cave, yield* layCaveWalls(this.ground, [tile.node], this.caves, this.isLight));
    tile.isCaveStale = false;
  }

  private layPits() {
    clearGroup(this.pits);
    if (this.ground.cuts.length) this.pits.add(createMesh(this.materials, drawPits(this.ground)));
  }

  private swapSkin(before: Mesh | null, geometry: BufferGeometry | null): Mesh | null {
    dropMesh(before);
    if (!geometry) return null;
    const mesh = createMesh(this.materials, geometry, true);
    this.terrain.add(mesh);
    return mesh;
  }

  /// Стіна міняє лише мапу ґрунту, а вода ще й далину: долина річки йде до обрію. Споруди за краєм світу опускають її під себе.
  private *layFar(nodes: readonly WorldNode[]): Steps<void> {
    const farKey = [...nodes.filter((node) => FAR_KINDS.includes(node.kind)), JSON.stringify(this.ground.yards), this.ground.map?.isFarmed];
    if (isSameList(farKey, this.farKey)) return;
    yield;
    this.layPits();
    const land = yield* layOutskirts(this.ground);
    const beyond = `${this.ground.map?.beyond} ${this.ground.map?.isFarmed}`;
    if (beyond === this.farBeyond && isSamePlace(land, this.farLand)) land?.dispose();
    else {
      const woods = yield* layFarWoods(this.ground);
      clearGroup(this.far);
      if (land) this.far.add(createMesh(this.materials, land, true));
      if (woods) this.far.add(createMesh(this.materials, woods));
      this.far.children.forEach((mesh) => { mesh.castShadow = false; });
      [this.farLand, this.farBeyond] = [land, beyond];
    }
    this.farKey = farKey;
  }
}

export function createMesh({ solid, terrain, shadows }: WorldMaterials, geometry: BufferGeometry, isTerrain = false): Mesh {
  const mesh = new Mesh(geometry, isTerrain ? terrain : solid);
  mesh.castShadow = mesh.receiveShadow = true;
  if (!isTerrain) { mesh.customDepthMaterial = shadows.depth; mesh.customDistanceMaterial = shadows.distance; }
  return mesh;
}

export const isSameList = (left: readonly unknown[], right: readonly unknown[]) => left.length === right.length && left.every((item, index) => item === right[index]);
const isSamePlace = (left: BufferGeometry | null, right: BufferGeometry | null) =>
  left === right || (left !== null && right !== null && isSameList(left.getAttribute("position").array as Float32Array as unknown as number[], right.getAttribute("position").array as Float32Array as unknown as number[]));
const dropMesh = (mesh: Mesh | null) => { mesh?.geometry.dispose(); mesh?.removeFromParent(); };
const keepSolid = (cave?: Cave) => cave && ((column: number, row: number) => cave.cover[row * cave.terrain.columns + column] === 0);
const clearGroup = (group: Group) => group.children.slice().forEach((mesh) => dropMesh(mesh as Mesh));

const isSameShape = (left: TerrainNode, right: TerrainNode) => left.cell === right.cell && left.columns === right.columns && left.rows === right.rows && left.at.every((value, axis) => value === right.at[axis]);
const isOverlapping = (left: Edge, right: Edge) => left.minX <= right.maxX && right.minX <= left.maxX && left.minZ <= right.maxZ && right.minZ <= left.maxZ;
const growEdge = ({ minX, minZ, maxX, maxZ }: Edge, by: number): Edge => ({ minX: minX - by, minZ: minZ - by, maxX: maxX + by, maxZ: maxZ + by });
const joinEdges = (edges: readonly Edge[]): Edge => ({ minX: Math.min(...edges.map(({ minX }) => minX)), minZ: Math.min(...edges.map(({ minZ }) => minZ)), maxX: Math.max(...edges.map(({ maxX }) => maxX)), maxZ: Math.max(...edges.map(({ maxZ }) => maxZ)) });
const findTileEdge = ({ at, cell, columns, rows }: TerrainNode): Edge => ({ minX: at[0] * M, minZ: at[2] * M, maxX: (at[0] + columns * cell) * M, maxZ: (at[2] + rows * cell) * M });
/// Яма може стояти під кутом: беремо коло довкола неї.
const findSpread = ({ at, size }: { at: readonly number[]; size: readonly number[] }): Edge => {
  const reach = Math.hypot(size[0], size[2]) / 2;
  return { minX: (at[0] - reach) * M, minZ: (at[2] - reach) * M, maxX: (at[0] + reach) * M, maxZ: (at[2] + reach) * M };
};

/// Де правка змінила рельєф і де лише фарбу.
function listChanges(before: Ground, now: Ground, cavesBefore: readonly CutNode[], caves: readonly CutNode[]): Changes {
  const old = new Map(before.terrains.map((node) => [node.id, node]));
  const changes: Changes = { land: [], paint: [] };
  for (const node of now.terrains) {
    const known = old.get(node.id);
    old.delete(node.id);
    if (known === node) continue;
    if (!known || !isSameShape(known, node)) { changes.land.push(findTileEdge(node), ...(known ? [findTileEdge(known)] : [])); changes.paint.push(findTileEdge(node)); continue; }
    const { columns } = node;
    changes.land.push(...findChanged(node, columns + 1, (at) => node.heights[at] !== known.heights[at], -1));
    changes.paint.push(...findChanged(node, columns, (at) => node.paint[at] !== known.paint[at] || node.growth?.biomes[at] !== known.growth?.biomes[at] || node.growth?.density[at] !== known.growth?.density[at] || node.growth?.seed !== known.growth?.seed, 0));
  }
  changes.land.push(...[...old.values()].map(findTileEdge));
  changes.land.push(...listMoved([...before.cuts, ...cavesBefore], [...now.cuts, ...caves]).map(findSpread));
  changes.land.push(...listMoved(before.stairs, now.stairs).map((stair) => growEdge(findSpread(stair), stair.size[2] * M)));
  changes.paint.push(...listMoved(before.bridges, now.bridges).map((bridge) => growEdge(findSpread(bridge), BRIDGE_REACH)));
  return changes;
}

function listMoved<Node extends WorldNode>(before: readonly Node[], now: readonly Node[]): Node[] {
  const [old, fresh] = [before, now].map((nodes) => new Map(nodes.map((node) => [JSON.stringify(node), node])));
  return [...[...old].filter(([key]) => !fresh.has(key)), ...[...fresh].filter(([key]) => !old.has(key))].map(([, node]) => node);
}

/// Найменша рамка довкола змінених місць сітки; around — на скільки клітинок назад тягнеться вплив вершини.
function findChanged({ at, cell, columns, rows }: TerrainNode, line: number, isChanged: (at: number) => boolean, around: number): Edge[] {
  const lines = around ? rows + 1 : rows;
  let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
  for (let row = 0; row < lines; row += 1)
    for (let column = 0; column < line; column += 1)
      if (isChanged(row * line + column)) [left, top, right, bottom] = [Math.min(left, column), Math.min(top, row), Math.max(right, column), Math.max(bottom, row)];
  if (right < 0) return [];
  const [startX, startZ] = [at[0], at[2]];
  return [{ minX: (startX + Math.max(0, left + around) * cell) * M, minZ: (startZ + Math.max(0, top + around) * cell) * M, maxX: (startX + Math.min(columns, right + 1) * cell) * M, maxZ: (startZ + Math.min(rows, bottom + 1) * cell) * M }];
}

/// Трикутники над зміненою землею згортаються в точку.
function hideNear(geometry: BufferGeometry, boxes: readonly Edge[]) {
  const [{ array: spots }, index] = [geometry.getAttribute("position"), geometry.index!];
  for (let at = 0; at < index.count; at += 3) {
    const [x, z] = [spots[index.array[at] * 3], spots[index.array[at] * 3 + 2]];
    if (boxes.some(({ minX, minZ, maxX, maxZ }) => x >= minX && x <= maxX && z >= minZ && z <= maxZ)) index.array.fill(0, at, at + 3);
  }
  index.needsUpdate = true;
}

/// Викопане під будівлею: земляні стінки видно, коли розріз відкриває підвал. Вище за ґрунт вони закривали б героя в підвалі.
function drawPits(ground: Ground): BufferGeometry {
  const writer = new MeshWriter();
  for (const { at, yaw, size } of ground.cuts) {
    const place = new Matrix4().makeRotationY(toRadians(yaw)).setPosition(at[0] * M, at[1] * M, at[2] * M);
    const [halfX, height, halfZ] = [size[0] * M / 2, size[1] * M, size[2] * M / 2];
    const findRim = (x: number, z: number) => {
      const spot = new Vector3(x, 0, z).applyMatrix4(place);
      return Math.min(height, Math.max(0, (ground.findHeight(spot.x, spot.z) ?? 0) - at[1] * M));
    };
    const corners = [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ]] as const;
    writer.within(place, () => {
      writer.use({ layer: "earth", tint: [0.42, 0.37, 0.34], glow: 0.35 });
      writer.quad([-halfX, 0, halfZ], [halfX, 0, halfZ], [halfX, 0, -halfZ], [-halfX, 0, -halfZ]);
      corners.forEach(([startX, startZ], index) => {
        const [endX, endZ] = corners[(index + 1) % corners.length];
        const length = Math.hypot(endX - startX, endZ - startZ);
        const pieces = Math.ceil(length / PIT_PIECE);
        const [outX, outZ] = [((endZ - startZ) / length) * PIT_LIP, ((startX - endX) / length) * PIT_LIP];
        /// На кутах відгин тягнеться ще й уздовж краю, до сусіднього: інакше між ними світить небо.
        const findLip = (x: number, z: number, along: number): [number, number, number] => {
          const [lipX, lipZ] = [x + outX - outZ * along, z + outZ + outX * along];
          return [lipX, findRim(lipX, lipZ) - 0.04, lipZ];
        };
        for (let piece = 0; piece < pieces; piece += 1) {
          const [x, z, nextX, nextZ] = [piece, piece + 1].flatMap((part) => [startX + (endX - startX) * part / pieces, startZ + (endZ - startZ) * part / pieces]);
          writer.quad([x, 0, z], [nextX, 0, nextZ], [nextX, findRim(nextX, nextZ), nextZ], [x, findRim(x, z), z]);
          writer.quad([x, findRim(x, z), z], [nextX, findRim(nextX, nextZ), nextZ], findLip(nextX, nextZ, piece === pieces - 1 ? 1 : 0), findLip(x, z, piece ? 0 : -1));
        }
      });
    });
  }
  return writer.build();
}
