import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Vector3, type Material } from "three";
import { EMPTY_RUNTIME, type LightNode, type TerrainNode, type WallNode, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { findBurning } from "@/rules/world3d/prop-lights";
import { isPropModel } from "@/rules/world3d/props";
import { toRadians } from "@/rules/world3d/units";
import type { Season } from "./draw-trees";
import { findPropDraw } from "./draw-props";
import { drawCandles, drawFlame, drawPropFlames } from "./prop-parts";
import { drawBridge } from "./build-bridges";
import { drawRoof, findRoofSite, type RoofSite } from "./build-roofs";
import { describeSwings, findWallSwings } from "./door-swing";
import { drawBlock, drawHatch, drawLadder, drawSlab, drawStairs, drawWall, hasHewnStone } from "./build-structures";
import { buildCliffs } from "./draw-cliffs";
import { buildFarWoods, buildOutskirts } from "./build-outskirts";
import { buildTerrainGeometry, readGround, type Ground } from "./build-terrain";
import { buildGroundMap } from "./ground-map";
import { createDice, hashText, hexTint, MeshWriter, type Leaf, type PlacedModel } from "./mesh-writer";
import { easeTurn, isTurning, ModelBatches } from "./model-batches";
import { findPackedModel } from "./prop-models";
import { findWallSite, isUnderCover, listNeighbours, type WallNeighbours, type WallSite } from "./wall-site";
import { aimGround, type createShadowMaterials } from "./world-material";

const CHUNK_METERS = 32;
const M = 0.001;
/// Рельєф вирізано клітинками, а яма рівна: земля заходить під край, щоб крізь щілину не світило небо.
const PIT_LIP = 0.6;
const PIT_PIECE = 0.5;
const GROUND_KINDS: readonly WorldNode["kind"][] = ["terrain", "cut", "water", "wall", "slab", "stairs", "block", "prop"];
const isSameList = (left: readonly unknown[], right: readonly unknown[]) => left.length === right.length && left.every((item, index) => item === right[index]);
/// Нормалі й скелі читають землю трохи за краєм своєї плитки.
const TILE_REACH_MM = 2500;
const listShape = ({ at, cell, columns, rows, heights }: TerrainNode) => [...at, cell, columns, rows, heights];
/// Сусід бачить лише смугу землі за своїм краєм (скелі — на клітинку далі): мазок посеред плитки його не чіпає.
function listStrip(near: TerrainNode, tile: TerrainNode): number[] {
  const reach = Math.max(TILE_REACH_MM, tile.cell + 1000);
  const findSpan = (axis: 0 | 2, side: "columns" | "rows") => [
    Math.max(0, Math.floor((tile.at[axis] - reach - near.at[axis]) / near.cell)),
    Math.min(near[side], Math.ceil((tile.at[axis] + tile[side] * tile.cell + reach - near.at[axis]) / near.cell)) + 1,
  ];
  const [[left, right], [top, bottom]] = [findSpan(0, "columns"), findSpan(2, "rows")];
  const strip = [...near.at, near.cell, near.columns, near.rows];
  for (let row = top; row < bottom; row += 1) strip.push(...near.heights.slice(row * (near.columns + 1) + left, row * (near.columns + 1) + right));
  return strip;
}
const listPaints = (terrains: readonly TerrainNode[]) => terrains.flatMap(({ paint, growth }) => [paint, growth]);
type Tile = { own: readonly unknown[]; around: readonly unknown[]; meshes: Mesh[] };
type Drawn = { node: WorldNode; stateKey: string; geometry: BufferGeometry; leaves: Leaf[]; models: PlacedModel[]; spin: SpinPart | null; chunk: string };
type Surroundings = { site: WallSite | null; isSheltered: boolean; roofSite?: RoofSite };
type SpinPart = { geometry: BufferGeometry; place: Matrix4; height: number };
type LeafMesh = { mesh: Mesh; leaf: Leaf; turn: number };
export type WorldMaterials = { solid: Material; terrain: Material; shadows: ReturnType<typeof createShadowMaterials> };

/// Статичний світ: кварталами в одному меші кожен. Змінений вузол перебудовує лише себе й свій квартал.
export class WorldMesh {
  readonly root = new Group();
  readonly parts = new Map<string, number>();
  private readonly drawn = new Map<string, Drawn>();
  private readonly chunks = new Map<string, Mesh>();
  private readonly leaves = new Map<string, LeafMesh>();
  private readonly spins = new Map<string, Group>();
  private terrainKey: readonly WorldNode[] = [];
  private groundKey: readonly WorldNode[] = [];
  private burning = findBurning([], EMPTY_RUNTIME);
  private readonly terrain = new Group();
  private readonly tiles = new Map<string, Tile>();
  private readonly pits = new Group();
  private readonly far = new Group();
  private farKey = "";
  private yardKey = "";
  private isRough = false;
  private readonly models: ModelBatches;
  private last: { nodes: readonly WorldNode[]; runtime: WorldRuntime } = { nodes: [], runtime: EMPTY_RUNTIME };
  ground: Ground = readGround([]);

  constructor(private readonly materials: WorldMaterials, private readonly isLight = false) {
    this.models = new ModelBatches(materials, isLight);
    this.root.add(this.terrain, this.pits, this.far, this.models.root);
  }

  findPart = (key: string): number => {
    const known = this.parts.get(key);
    if (known !== undefined) return known;
    const part = Math.min(4095, this.parts.size + 1);
    this.parts.set(key, part);
    return part;
  };

  /// isRough — посеред жесту редактора: наступний показ без нього все доробить.
  show(nodes: readonly WorldNode[], runtime: WorldRuntime, isRough = false) {
    this.last = { nodes, runtime };
    this.showTerrain(nodes, isRough);
    const neighbours = listNeighbours(nodes);
    this.burning = findBurning(nodes, runtime);
    const changed = new Set<string>();
    const seen = new Set<string>();
    for (const node of nodes) {
      if (node.kind === "terrain" || node.kind === "cut" || node.kind === "water" || node.kind === "zone") continue;
      seen.add(node.id);
      const site = node.kind === "wall" ? this.findSite(node, neighbours) : null;
      const isSheltered = !site && isUnderCover(node.at, neighbours.covers);
      const roofSite = node.kind === "roof" ? findRoofSite(node, neighbours) : undefined;
      const stateKey = `${isSheltered} ${roofSite ? JSON.stringify(roofSite) : ""} ${this.findFire(node)} ${findStateKey(node, runtime)}${site ? JSON.stringify(site) : this.findSeason(node)} ${describeSwings(this.findSwings(node))}`;
      const before = this.drawn.get(node.id);
      if (before?.node === node && before.stateKey === stateKey) continue;
      if (before) this.forget(before, changed);
      const next = this.draw(node, runtime, stateKey, { site, isSheltered, roofSite });
      this.drawn.set(node.id, next);
      changed.add(next.chunk);
      this.placeLeaves(next);
      this.placeSpin(next);
      this.models.place(node.id, next.models, runtime.openings[node.id] === "open");
    }
    for (const [id, drawn] of this.drawn) if (!seen.has(id)) { this.forget(drawn, changed); this.models.remove(id); this.drawn.delete(id); }
    const alive = new Set([...this.drawn.values()].flatMap(({ leaves }) => leaves.map(({ key }) => key)));
    for (const [key, { mesh }] of this.leaves) if (!alive.has(key)) { mesh.geometry.dispose(); mesh.removeFromParent(); this.leaves.delete(key); }
    changed.forEach((chunk) => this.mergeChunk(chunk));
  }

  /// Приїхали файли моделей: перемальовуються лише предмети, що на них чекали.
  refresh() {
    this.models.chooseAgain();
    this.show(this.last.nodes, this.last.runtime, this.isRough);
  }

  /// Повертає true, поки щось рухається: тоді тіні треба оновити.
  animate(seconds: number, spinTurn: number, eye: Vector3): boolean {
    let isMoving = this.models.animate(seconds, eye);
    for (const leaf of this.leaves.values()) {
      if (!isTurning(leaf.turn, leaf.leaf.turn)) continue;
      isMoving = true;
      leaf.turn = easeTurn(leaf.turn, leaf.leaf.turn, seconds);
      placeLeaf(leaf);
    }
    for (const spin of this.spins.values()) spin.children[0].rotation.x = spinTurn;
    return isMoving;
  }

  dispose() {
    this.chunks.forEach((mesh) => mesh.geometry.dispose());
    this.leaves.forEach(({ mesh }) => mesh.geometry.dispose());
    this.drawn.forEach(({ geometry, spin }) => { geometry.dispose(); spin?.geometry.dispose(); });
    this.models.dispose();
    [this.terrain, this.pits, this.far].forEach(clearGroup);
    this.ground.map?.texture.dispose();
    this.root.removeFromParent();
  }

  /// Стіна чи ставок міняє лише мапу ґрунту: рельєф перебудовується тільки від землі й вирізів.
  private showTerrain(nodes: readonly WorldNode[], isRough: boolean) {
    const groundKey = nodes.filter((node) => GROUND_KINDS.includes(node.kind));
    if (isSameList(groundKey, this.groundKey) && (isRough || !this.isRough)) return;
    this.groundKey = groundKey;
    this.isRough = isRough;
    const { map, terrains } = this.ground;
    this.ground = readGround(nodes);
    if (isRough && isSameList(listPaints(terrains), listPaints(this.ground.terrains))) this.ground.map = map;
    else this.showGroundMap(nodes, map);
    this.showTiles(isRough);
    const terrainKey = nodes.filter((node) => node.kind === "terrain" || node.kind === "cut");
    if (isRough) return;
    const yardKey = JSON.stringify(this.ground.yards);
    if (isSameList(terrainKey, this.terrainKey)) {
      if (yardKey !== this.yardKey) this.showFar(yardKey);
      return;
    }
    this.terrainKey = terrainKey;
    clearGroup(this.pits);
    if (this.ground.cuts.length) this.pits.add(this.createMesh(drawPits(this.ground)));
    this.showFar(yardKey);
  }

  private showGroundMap(nodes: readonly WorldNode[], before: Ground["map"]) {
    before?.texture.dispose();
    this.ground.map = buildGroundMap(this.ground, nodes);
    if (this.ground.map) aimGround(this.materials.terrain, this.ground.map);
  }

  /// Перебудовується лише плитка, що змінилася; сусідні отримують нові нормалі після жесту, що дійшов до їхнього краю.
  private showTiles(isRough: boolean) {
    const { terrains, cuts } = this.ground;
    const seen = new Set(terrains.map(({ id }) => id));
    for (const [id, { meshes }] of this.tiles) if (!seen.has(id)) { meshes.forEach(dropMesh); this.tiles.delete(id); }
    for (const terrain of terrains) {
      const own = [...listShape(terrain), ...cuts];
      const around = terrains.filter((other) => other !== terrain && isNear(terrain, other)).flatMap((other) => listStrip(other, terrain));
      const before = this.tiles.get(terrain.id);
      if (before && isSameList(before.own, own) && (isRough || isSameList(before.around, around))) continue;
      before?.meshes.forEach(dropMesh);
      const cliffs = buildCliffs(this.ground, [terrain], this.isLight);
      const meshes = [buildTerrainGeometry(terrain, this.ground, this.isLight), ...(cliffs ? [cliffs] : [])].map((geometry) => this.createMesh(geometry, true));
      /// Рівна земля тіні майже не кидає: кручі поруч роблять це самі.
      meshes[0].castShadow = !this.isLight;
      this.terrain.add(...meshes);
      this.tiles.set(terrain.id, { own, around, meshes });
    }
  }

  /// Далина й ліс на обрії залежать від краю світу й споруд за ним.
  private showFar(yardKey: string) {
    this.yardKey = yardKey;
    const land = buildOutskirts(this.ground);
    const farKey = land ? `${this.ground.map?.beyond}:${land.getAttribute("position").array.join()}` : "";
    if (farKey === this.farKey) return land?.dispose();
    this.farKey = farKey;
    clearGroup(this.far);
    const woods = buildFarWoods(this.ground);
    if (land) this.far.add(this.createMesh(land, true));
    if (woods) this.far.add(this.createMesh(woods));
    this.far.children.forEach((mesh) => { mesh.castShadow = false; });
  }

  private createMesh(geometry: BufferGeometry, isTerrain = false): Mesh {
    const mesh = new Mesh(geometry, isTerrain ? this.materials.terrain : this.materials.solid);
    mesh.castShadow = mesh.receiveShadow = true;
    if (!isTerrain) { mesh.customDepthMaterial = this.materials.shadows.depth; mesh.customDistanceMaterial = this.materials.shadows.distance; }
    return mesh;
  }

  private draw(node: WorldNode, runtime: WorldRuntime, stateKey: string, { site, isSheltered, roofSite }: Surroundings): Drawn {
    const writer = new MeshWriter(this.isLight);
    writer.isSheltered = isSheltered;
    writer.part = this.findPart(node.id);
    let spin: SpinPart | null = null;
    const place = new Matrix4().makeRotationY(toRadians(node.yaw)).setPosition(node.at[0] * M, node.at[1] * M, node.at[2] * M);
    if (node.kind === "prop" && node.model === "millWheel") {
      this.drawNode(writer, node, runtime, site);
      spin = { geometry: writer.build(), place, height: 2.6 * node.scale };
      return { node, stateKey, geometry: new MeshWriter().build(), leaves: [], models: [], spin, chunk: findChunk(node) };
    }
    writer.within(place, () => (node.kind === "roof" ? drawRoof(writer, node, roofSite) : this.drawNode(writer, node, runtime, site)));
    return { node, stateKey, geometry: writer.build(), leaves: writer.leaves, models: writer.models, spin, chunk: findChunk(node) };
  }

  private drawNode(writer: MeshWriter, node: WorldNode, runtime: WorldRuntime, site: WallSite | null) {
    if (node.kind === "wall" && site) return drawWall(writer, node, runtime, this.findPart, site, this.findSwings(node));
    const fire = this.findFire(node);
    if (fire === "carried") return;
    drawNode(writer, node, runtime, this.findSeason(node));
    if (fire === "burning" && node.kind === "prop") writer.within(new Matrix4().makeScale(node.scale, node.scale, node.scale), () => drawPropFlames(writer, node.model, createDice(hashText(node.id))));
  }

  /// Полумʼя свічника малює сам свічник, коли його світло ввімкнене; вузол світла при ньому лише світить.
  private findFire = ({ id }: WorldNode) => (this.burning.props.has(id) ? "burning" : this.burning.carried.has(id) ? "carried" : "");

  private findSwings = (node: WorldNode) => findWallSwings(node, this.last.nodes);

  private findSite(node: WallNode, neighbours: WallNeighbours): WallSite {
    const ground = this.ground.findHeight(node.at[0] * M, node.at[2] * M);
    return findWallSite(node, ground === null ? null : ground / M, neighbours);
  }

  /// Дерева жовтіють там, де будівничий намалював осінню землю.
  private findSeason({ kind, at: [x, , z] }: WorldNode): Season {
    if (kind !== "prop") return "green";
    const spots = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].map(([dx, dz]) => this.ground.findPaint(x * M + dx, z * M + dz));
    return spots.filter((paint) => paint === "autumn").length > 1 ? "autumn" : "green";
  }

  private forget(drawn: Drawn, changed: Set<string>) {
    drawn.geometry.dispose();
    changed.add(drawn.chunk);
    const spin = this.spins.get(drawn.node.id);
    if (!spin) return;
    drawn.spin?.geometry.dispose();
    spin.removeFromParent();
    this.spins.delete(drawn.node.id);
  }

  private placeLeaves(drawn: Drawn) {
    for (const leaf of drawn.leaves) {
      const known = this.leaves.get(leaf.key);
      const mesh = known?.mesh ?? this.createMesh(leaf.geometry);
      if (known) { known.mesh.geometry.dispose(); mesh.geometry = leaf.geometry; }
      else this.root.add(mesh);
      const next = { mesh, leaf, turn: known?.turn ?? leaf.turn };
      this.leaves.set(leaf.key, next);
      placeLeaf(next);
    }
  }

  private placeSpin(drawn: Drawn) {
    if (!drawn.spin) return;
    const group = new Group();
    group.applyMatrix4(drawn.spin.place);
    drawn.spin.geometry.translate(0, -drawn.spin.height, 0);
    const mesh = this.createMesh(drawn.spin.geometry);
    mesh.position.y = drawn.spin.height;
    group.add(mesh);
    this.root.add(group);
    this.spins.set(drawn.node.id, group);
  }

  private mergeChunk(chunk: string) {
    const geometries = [...this.drawn.values()].filter((drawn) => drawn.chunk === chunk).map(({ geometry }) => geometry);
    const before = this.chunks.get(chunk);
    before?.geometry.dispose();
    const merged = mergeSolids(geometries);
    if (!merged) { before?.removeFromParent(); this.chunks.delete(chunk); return; }
    if (before) { before.geometry = merged; return; }
    const mesh = this.createMesh(merged);
    this.chunks.set(chunk, mesh);
    this.root.add(mesh);
  }
}

const dropMesh = (mesh: Mesh) => { mesh.geometry.dispose(); mesh.removeFromParent(); };
const clearGroup = (group: Group) => group.children.slice().forEach((mesh) => dropMesh(mesh as Mesh));
const isNear = (left: TerrainNode, right: TerrainNode) =>
  ([[0, "columns"], [2, "rows"]] as const).every(([axis, count]) =>
    left.at[axis] - TILE_REACH_MM < right.at[axis] + right[count] * right.cell && right.at[axis] - TILE_REACH_MM < left.at[axis] + left[count] * left.cell);

const findChunk = (node: WorldNode) => `${Math.floor((node.at[0] * M) / CHUNK_METERS)}:${Math.floor((node.at[2] * M) / CHUNK_METERS)}`;

function placeLeaf({ mesh, leaf, turn }: LeafMesh) {
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(leaf.place).multiply(leaf.axis === "y" ? new Matrix4().makeRotationY(turn) : new Matrix4().makeRotationZ(turn));
  mesh.matrixWorldNeedsUpdate = true;
}

function findStateKey(node: WorldNode, runtime: WorldRuntime): string {
  if (node.kind === "wall") return (hasHewnStone(node, runtime) && findPackedModel("fortress-keystone") ? "packed" : "") + node.openings.map((opening) => runtime.openings[`${node.id}:${opening.id}`] ?? "").join();
  if (node.kind === "prop") { const packed = findPackedModel(node.model); return packed ? `packed ${Object.keys(packed.pieces).length ? runtime.openings[node.id] ?? "" : ""}` : ""; }
  if (node.kind === "hatch") return runtime.openings[node.id] ?? "";
  return node.kind === "light" ? String(runtime.lights[node.id] ?? "") : "";
}

/// Квартал зливається з вузлів, тож після заливки вершини тримає лише відеокарта. Втрата GPU будує сцену наново.
const freeAfterUpload = (attribute: BufferAttribute) => attribute.onUpload(() => { attribute.array = new Float32Array(0); });

/// Кількість вершин усіх стін кварталу відома наперед, тож зливаємо без проміжних масивів.
function mergeSolids(geometries: readonly BufferGeometry[]): BufferGeometry | null {
  const total = geometries.reduce((sum, geometry) => sum + geometry.getAttribute("position").count, 0);
  if (!total) return null;
  const merged = new BufferGeometry();
  for (const name of ["position", "normal", "uv", "color", "meta"]) {
    const sample = geometries[0].getAttribute(name) as BufferAttribute;
    const array = new (sample.array.constructor as new (length: number) => Float32Array)(total * sample.itemSize);
    let offset = 0;
    for (const geometry of geometries) { const part = geometry.getAttribute(name) as BufferAttribute; array.set(part.array as Float32Array, offset); offset += part.array.length; }
    merged.setAttribute(name, freeAfterUpload(new BufferAttribute(array, sample.itemSize, sample.normalized)));
  }
  merged.computeBoundingSphere();
  return merged;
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
        const findLip = (x: number, z: number): [number, number, number] => [x + outX, findRim(x + outX, z + outZ) - 0.04, z + outZ];
        for (let piece = 0; piece < pieces; piece += 1) {
          const [x, z, nextX, nextZ] = [piece, piece + 1].flatMap((part) => [startX + (endX - startX) * part / pieces, startZ + (endZ - startZ) * part / pieces]);
          writer.quad([x, 0, z], [nextX, 0, nextZ], [nextX, findRim(nextX, nextZ), nextZ], [x, findRim(x, z), z]);
          writer.quad([x, findRim(x, z), z], [nextX, findRim(nextX, nextZ), nextZ], findLip(nextX, nextZ), findLip(x, z));
        }
      });
    });
  }
  return writer.build();
}

function drawNode(writer: MeshWriter, node: WorldNode, runtime: WorldRuntime, season: Season) {
  const dice = createDice(hashText(node.id));
  switch (node.kind) {
    case "slab": return drawSlab(writer, node);
    case "stairs": return drawStairs(writer, node);
    case "ladder": return drawLadder(writer, node);
    case "bridge": return drawBridge(writer, node);
    case "hatch": return drawHatch(writer, node, runtime);
    case "block": return drawBlock(writer, node);
    case "light": return drawFixture(writer, node, runtime);
    case "prop": {
      if (!isPropModel(node.model)) return;
      const tint = node.tint === undefined ? null : hexTint(node.tint);
      return writer.within(new Matrix4().makeScale(node.scale, node.scale, node.scale), () => findPropDraw(node.model as never)(writer, dice, tint, season));
    }
    default: return;
  }
}

function drawFixture(writer: MeshWriter, node: LightNode, runtime: WorldRuntime) {
  const dice = createDice(hashText(node.id));
  const isOn = runtime.lights[node.id] ? runtime.lights[node.id] === "on" : !node.isOff;
  const glow = hexTint(node.color);
  if (node.style === "lantern") {
    writer.use({ layer: "iron" });
    for (const y of [-0.17, 0.15]) writer.lathe([[0.02, y], [0.11, y + 0.005], [0.115, y + 0.03], [0.03, y + 0.04]], 6);
    writer.lathe([[0.12, 0.17], [0.07, 0.24], [0.02, 0.28], [0, 0.29]], 6);
    for (let bar = 0; bar < 6; bar += 1) writer.box([Math.sin(bar * 1.0472) * 0.095, 0, Math.cos(bar * 1.0472) * 0.095], [0.012, 0.32, 0.012], 0);
    writer.tube(Array.from({ length: 9 }, (_, index) => [Math.cos((index / 8) * 3.1416) * 0.06, 0.29 + Math.sin((index / 8) * 3.1416) * 0.07, 0] as const), [0.007], 5);
    writer.use({ layer: "wax", tint: isOn ? [glow[0] * 3, glow[1] * 2.6, glow[2] * 2] : [0.15, 0.14, 0.12], glow: isOn ? 1 : 0 });
    writer.lathe([[0.02, -0.12], [0.075, -0.1], [0.075, 0.11], [0.02, 0.13]], 8);
  }
  if (node.style === "torch") {
    writer.use({ layer: "darkwood" });
    writer.tube([[0, -0.5, 0.12], [0, 0, 0]], [0.022, 0.032], 7);
    writer.use({ layer: "iron" });
    writer.lathe([[0.035, -0.08], [0.055, 0.02], [0.05, 0.03]], 8);
    if (isOn) drawFlame(writer, dice, 0.3);
  }
  if (node.style === "candle" && isOn) drawCandles(writer, dice, [[0, 0, 0], [0.08, 0, 0.03], [-0.05, 0, 0.07]]);
  if (node.style === "crystal") { writer.use({ layer: "crystal", tint: glow, glow: isOn ? 1 : 0.05 }); writer.boulder([0, 0, 0], [0.2, 0.34, 0.2], dice, 1); }
}
