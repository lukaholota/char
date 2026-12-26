import { BufferAttribute, BufferGeometry, Group, Matrix4, type Mesh, type Vector3 } from "three";
import { EMPTY_RUNTIME, type LightNode, type WallNode, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { findBurning } from "@/rules/world3d/prop-lights";
import { isPropModel } from "@/rules/world3d/props";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { toRadians } from "@/rules/world3d/units";
import type { Season } from "./draw-trees";
import { findPropDraw } from "./draw-props";
import { drawCandles, drawFlame, drawPropFlames } from "./prop-parts";
import { drawBridge } from "./build-bridges";
import { drawRoof, findRoofSite, type RoofSite } from "./build-roofs";
import { describeSwings, findWallSwings } from "./door-swing";
import { drawBlock, drawHatch, drawLadder, drawSlab, drawStairs, drawWall, hasHewnStone } from "./build-structures";
import { dressCaves, isCaveDressing } from "./draw-cave-dressing";
import { findVaultColumns } from "./draw-vault";
import type { CliffDetail } from "./draw-cliffs";
import { createMesh, isSameList, LandMesh, type WorldMaterials } from "./land-mesh";
import { createDice, hashText, hexTint, MeshWriter, type Leaf, type PlacedModel } from "./mesh-writer";
import { easeTurn, isTurning, ModelBatches } from "./model-batches";
import { findPackedModel } from "./prop-models";
import { findWallSite, isUnderCover, listNeighbours, type WallNeighbours, type WallSite } from "./wall-site";

export type { WorldMaterials };

const CHUNK_METERS = 32;
const M = 0.001;
const GROVE_SIZE = 10;
const CAVE_DRESSING = "cave-dressing";
/// Скільки кадру віддавати землі, що ще доробляється.
const LAND_SLICE_MS = 6;
type Drawn = { node: WorldNode; stateKey: string; geometry: BufferGeometry; leaves: Leaf[]; models: PlacedModel[]; spin: SpinPart | null; chunk: string };
type Surroundings = { site: WallSite | null; isSheltered: boolean; roofSite?: RoofSite };
type SpinPart = { geometry: BufferGeometry; place: Matrix4; height: number };
type LeafMesh = { mesh: Mesh; leaf: Leaf; turn: number };

/// Статичний світ: кварталами в одному меші кожен. Змінений вузол перебудовує лише себе й свій квартал.
export class WorldMesh {
  readonly root = new Group();
  readonly parts = new Map<string, number>();
  private readonly drawn = new Map<string, Drawn>();
  private readonly chunks = new Map<string, Mesh>();
  private readonly leaves = new Map<string, LeafMesh>();
  private readonly spins = new Map<string, Group>();
  /// Квартали, чиї вузли вже змінились, а злитий меш ще старий.
  private readonly stale = new Set<string>();
  private burning = findBurning([], EMPTY_RUNTIME);
  private isRough = false;
  private isAssembling = false;
  private hasLateModels = false;
  private caveKey: readonly WorldNode[] = [];
  private readonly models: ModelBatches;
  private last: { nodes: readonly WorldNode[]; runtime: WorldRuntime } = { nodes: [], runtime: EMPTY_RUNTIME };
  readonly land: LandMesh;

  constructor(private readonly materials: WorldMaterials, private readonly isLight = false, cliffs: CliffDetail = isLight ? "light" : "high") {
    this.models = new ModelBatches(materials, isLight);
    this.land = new LandMesh(materials, isLight, cliffs);
    this.root.add(this.land.root, this.models.root);
  }

  get ground() { return this.land.ground; }

  findPart = (key: string): number => {
    const known = this.parts.get(key);
    if (known !== undefined) return known;
    const part = Math.min(4095, this.parts.size + 1);
    this.parts.set(key, part);
    return part;
  };

  /// isRough — посеред жесту редактора: наступний показ без нього все доробить.
  show(nodes: readonly WorldNode[], runtime: WorldRuntime, isRough = false) {
    finishSteps(this.showSteps(nodes, runtime, isRough));
  }

  /// Те саме порціями. Кинути посеред дороги можна: наступний показ доробить.
  *showSteps(nodes: readonly WorldNode[], runtime: WorldRuntime, isRough = false): Steps<void> {
    this.last = { nodes, runtime };
    this.isRough = isRough;
    this.isAssembling = true;
    yield* this.land.show(nodes, isRough);
    yield* this.placeNodes(nodes, runtime);
    if (!isRough) this.dressCaves(nodes);
    this.isAssembling = false;
    if (!this.hasLateModels) return;
    this.hasLateModels = false;
    yield;
    yield* this.redrawModels();
  }

  private *placeNodes(nodes: readonly WorldNode[], runtime: WorldRuntime): Steps<void> {
    const neighbours = listNeighbours(nodes);
    this.burning = findBurning(nodes, runtime);
    const seen = new Set<string>();
    for (const node of nodes) {
      if (node.kind === "terrain" || node.kind === "cut" || node.kind === "water" || node.kind === "zone") continue;
      seen.add(node.id);
      const site = node.kind === "wall" ? this.findSite(node, neighbours) : null;
      const isSheltered = !site && isUnderCover(node.at, neighbours.covers);
      const roofSite = node.kind === "roof" ? { ...findRoofSite(node, neighbours), columns: findVaultColumns(node, nodes) } : undefined;
      const stateKey = `${isSheltered} ${roofSite ? JSON.stringify(roofSite) : ""} ${this.findFire(node)} ${findStateKey(node, runtime)}${site ? JSON.stringify(site) : this.findSeason(node)} ${describeSwings(this.findSwings(node))}`;
      const before = this.drawn.get(node.id);
      if (before?.node === node && before.stateKey === stateKey) continue;
      const next = yield* this.draw(node, runtime, stateKey, { site, isSheltered, roofSite });
      if (before) this.forget(before);
      this.drawn.set(node.id, next);
      this.stale.add(next.chunk);
      this.placeLeaves(next);
      this.placeSpin(next);
      this.models.place(node.id, next.models, runtime.openings[node.id] === "open");
      yield;
    }
    for (const [id, drawn] of this.drawn) if (!seen.has(id)) { this.forget(drawn); this.models.remove(id); this.drawn.delete(id); }
    const alive = new Set([...this.drawn.values()].flatMap(({ leaves }) => leaves.map(({ key }) => key)));
    for (const [key, { mesh }] of this.leaves) if (!alive.has(key)) { mesh.geometry.dispose(); mesh.removeFromParent(); this.leaves.delete(key); }
    for (const chunk of this.stale) { yield* this.mergeChunk(chunk); this.stale.delete(chunk); yield; }
  }

  private dressCaves(nodes: readonly WorldNode[]) {
    const caveKey = nodes.filter(isCaveDressing);
    if (isSameList(caveKey, this.caveKey)) return;
    this.caveKey = caveKey;
    this.models.place(CAVE_DRESSING, dressCaves(nodes, this.ground, this.isLight, findPackedModel), false);
  }

  /// Приїхали файли моделей: перемальовуються лише предмети, що на них чекали.
  refresh() {
    if (this.isAssembling) this.hasLateModels = true;
    else finishSteps(this.redrawModels());
  }

  private *redrawModels(): Steps<void> {
    this.models.chooseAgain();
    this.caveKey = [];
    yield* this.showSteps(this.last.nodes, this.last.runtime, this.isRough);
  }

  /// Повертає true, поки щось рухається: тоді тіні треба оновити.
  animate(seconds: number, spinTurn: number, eye: Vector3): boolean {
    const isLandReady = this.land.advance(LAND_SLICE_MS);
    let isMoving = this.models.animate(seconds, eye) || isLandReady;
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
    this.land.dispose();
    this.root.removeFromParent();
  }

  private *draw(node: WorldNode, runtime: WorldRuntime, stateKey: string, { site, isSheltered, roofSite }: Surroundings): Steps<Drawn> {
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
    yield;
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

  /// Ліс зелений, хоч під ним і опале листя; осіннім гай роблять осінній біом або намальована осіння земля.
  private findSeason({ kind, at: [x, , z] }: WorldNode): Season {
    if (kind !== "prop") return "green";
    const { biome } = this.ground.findGrowth(x * M, z * M);
    const spots = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].map(([dx, dz]) => this.ground.findPaint(x * M + dx, z * M + dz));
    return pickSeason(x * M, z * M, biome !== "forest" && spots.filter((paint) => paint === "autumn").length > 1);
  }

  private forget(drawn: Drawn) {
    drawn.geometry.dispose();
    this.stale.add(drawn.chunk);
    const spin = this.spins.get(drawn.node.id);
    if (!spin) return;
    drawn.spin?.geometry.dispose();
    spin.removeFromParent();
    this.spins.delete(drawn.node.id);
  }

  private placeLeaves(drawn: Drawn) {
    for (const leaf of drawn.leaves) {
      const known = this.leaves.get(leaf.key);
      const mesh = known?.mesh ?? createMesh(this.materials, leaf.geometry);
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
    const mesh = createMesh(this.materials, drawn.spin.geometry);
    mesh.position.y = drawn.spin.height;
    group.add(mesh);
    this.root.add(group);
    this.spins.set(drawn.node.id, group);
  }

  private *mergeChunk(chunk: string): Steps<void> {
    const geometries = [...this.drawn.values()].filter((drawn) => drawn.chunk === chunk).map(({ geometry }) => geometry);
    const before = this.chunks.get(chunk);
    const merged = yield* mergeBySteps(geometries);
    before?.geometry.dispose();
    if (!merged) { before?.removeFromParent(); this.chunks.delete(chunk); return; }
    if (before) { before.geometry = merged; return; }
    const mesh = createMesh(this.materials, merged);
    this.chunks.set(chunk, mesh);
    this.root.add(mesh);
  }
}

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
export const mergeSolids = (geometries: readonly BufferGeometry[]) => finishSteps(mergeBySteps(geometries));

function* mergeBySteps(geometries: readonly BufferGeometry[]): Steps<BufferGeometry | null> {
  const total = geometries.reduce((sum, geometry) => sum + geometry.getAttribute("position").count, 0);
  if (!total) return null;
  const merged = new BufferGeometry();
  for (const name of ["position", "normal", "uv", "color", "meta"]) {
    const sample = geometries[0].getAttribute(name) as BufferAttribute;
    const array = new (sample.array.constructor as new (length: number) => Float32Array)(total * sample.itemSize);
    let offset = 0;
    for (const geometry of geometries) { const part = geometry.getAttribute(name) as BufferAttribute; array.set(part.array as Float32Array, offset); offset += part.array.length; }
    merged.setAttribute(name, freeAfterUpload(new BufferAttribute(array, sample.itemSize, sample.normalized)));
    yield;
  }
  merged.computeBoundingSphere();
  return merged;
}

/// Тон крон іде гаями по 15–25 м: головний ≈70 %, споріднений ≈20 %, акцент ≈10 %.
export function pickSeason(x: number, z: number, isAutumn: boolean): Season {
  const tone = findNoise(x, z, GROVE_SIZE);
  if (tone > 0.54) return isAutumn ? "rust" : "gold";
  if (tone < -0.35) return isAutumn ? "gold" : "olive";
  return isAutumn ? "autumn" : "green";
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
