import { BufferAttribute, BufferGeometry, Group, Matrix4, type Mesh, type Vector3 } from "three";
import { isLand, EMPTY_RUNTIME, isCurtainDrawn, type BlockNode, type LightNode, type WallNode, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { findBurning } from "@/rules/world3d/prop-lights";
import { findPropScale } from "@/rules/world3d/prop-size";
import { isPropModel } from "@/rules/world3d/props";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { toRadians } from "@/rules/world3d/units";
import type { Season } from "./draw-trees";
import { growMushrooms } from "./draw-nature";
import { drawPictureBlock, type PictureLook } from "./draw-pictures";
import { findPropDraw } from "./draw-props";
import { drawCandles, drawFlame, drawPropFlames } from "./prop-parts";
import { drawBridge } from "./build-bridges";
import { createRoofTop } from "./bend-roof";
import { drawRoof, findRoofSite, type RoofSite } from "./build-roofs";
import { describeSwings, findWallSwings } from "./door-swing";
import { drawBlock, drawHatch, drawLadder, drawSlab, drawStairs, drawWall, hasHewnStone } from "./build-structures";
import { findCrustLean } from "./lean-crust";
import { dressCaves, isCaveDressing } from "./draw-cave-dressing";
import { findVaultColumns } from "./draw-vault";
import type { CliffDetail } from "./draw-cliffs";
import { createMesh, isSameList, LandMesh, type WorldMaterials } from "./land-mesh";
import { createDice, hashText, hexTint, MeshWriter, type Leaf, type PlacedModel } from "./mesh-writer";
import { easeTurn, isTurning, ModelBatches } from "./model-batches";
import { findPackedModel } from "./prop-models";
import { weldVertices } from "./weld-vertices";
import { countLeaves, shuffleLeaves, thinByDistance } from "./thin-crowns";
import { findWallSite, isUnderCover, listNeighbours, type WallNeighbours, type WallSite } from "./wall-site";

export type { WorldMaterials };

const CHUNK_METERS = 32;
/// Другорядне листя міряє відстань саме, тож його клітинки менші за квартал.
const GROVE_METERS = 16;
const M = 0.001;
const GROVE_SIZE = 10;
const CAVE_DRESSING = "cave-dressing";
/// Скільки кадру віддавати землі, що ще доробляється.
const LAND_SLICE_MS = 6;
type Drawn = { node: WorldNode; stateKey: string; geometry: BufferGeometry; leaves: Leaf[]; models: PlacedModel[]; spin: SpinPart | null; chunk: string; fine: BufferGeometry | null; grove: string; findRoofTop?: (x: number, z: number) => number };
type Surroundings = { site: WallSite | null; isSheltered: boolean; roofSite?: RoofSite };
type SpinPart = { geometry: BufferGeometry; place: Matrix4; height: number };
type LeafMesh = { mesh: Mesh; leaf: Leaf; turn: number };

/// Статичний світ: кварталами в одному меші кожен. Змінений вузол перебудовує лише себе й свій квартал.
export class WorldMesh {
  readonly root = new Group();
  /// Крутиться без упину, тож до нерухомого світу не належить: копія тіней ліхтарів запамʼятала б колесо застиглим.
  readonly turning = new Group();
  readonly parts = new Map<string, number>();
  private readonly drawn = new Map<string, Drawn>();
  private readonly chunks = new Map<string, Mesh>();
  private readonly leaves = new Map<string, LeafMesh>();
  private readonly spins = new Map<string, Group>();
  /// Квартали, чиї вузли вже змінились, а злитий меш ще старий.
  private readonly stale = new Set<string>();
  isUnderground = false;
  /// Чим накрити короб із картинкою 2D-мапи: null — її немає, лишається матеріал.
  findPicture: (block: BlockNode) => PictureLook | "waiting" | null = () => null;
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

  get ground() { return this.land.seen; }

  findPart = (key: string): number => {
    const known = this.parts.get(key);
    if (known !== undefined) return known;
    const part = Math.min(4095, this.parts.size + 1);
    this.parts.set(key, part);
    return part;
  };

  /// На скільки метрів намальований дах вищий за правила; точка світу — у міліметрах. Не дах — нуль.
  findRoofTop = (id: string, x: number, z: number): number => this.drawn.get(id)?.findRoofTop?.(x, z) ?? 0;

  /// Скільки трикутників дає кожен вузол зблизька: далекі рівні легші, тож для порівняння беремо найдокладніший.
  weighNodes(): Map<string, number> {
    const count = (geometry: BufferGeometry | null) => (geometry ? (geometry.index ?? geometry.getAttribute("position")).count / 3 : 0);
    return new Map([...this.drawn].map(([id, { geometry, fine, leaves, models }]) => [id, count(geometry) + count(fine)
      + leaves.reduce((sum, leaf) => sum + count(leaf.geometry), 0)
      + models.reduce((sum, { model: { levels, pieces } }) => sum + [levels, ...Object.values(pieces).map((piece) => piece.levels)].reduce((own, [near, middle]) => own + count(near ?? middle), 0), 0)]));
  }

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
      if (isLand(node) || node.kind === "cut" || node.kind === "water" || node.kind === "zone") continue;
      seen.add(node.id);
      const site = node.kind === "wall" ? this.findSite(node, neighbours) : null;
      const isSheltered = !site && isUnderCover(node.at, neighbours.covers);
      const roofSite = node.kind === "roof" ? { ...findRoofSite(node, neighbours), columns: findVaultColumns(node, nodes) } : undefined;
      const stateKey = `${isSheltered} ${roofSite ? JSON.stringify(roofSite) : ""} ${this.findFire(node)} ${findStateKey(node, runtime)}${this.findPictureKey(node)}${site ? JSON.stringify(site) : this.findSeason(node)} ${describeSwings(this.findSwings(node))} ${this.findLean(node)}`;
      const before = this.drawn.get(node.id);
      if (before?.node === node && before.stateKey === stateKey) continue;
      const next = yield* this.draw(node, runtime, stateKey, { site, isSheltered, roofSite });
      if (before) this.forget(before);
      this.drawn.set(node.id, next);
      this.markStale(next);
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

  /// Те саме порціями між кадрами: приїхали картинки предметів. Світ тим часом показали наново — він уже з ними.
  *catchUp(): Steps<void> {
    const { nodes, runtime } = this.last;
    for (const _ of this.showSteps(nodes, runtime, this.isRough)) {
      if (this.last.nodes !== nodes || this.last.runtime !== runtime) return;
      yield;
    }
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
    this.drawn.forEach(({ geometry, fine, spin }) => { geometry.dispose(); fine?.dispose(); spin?.geometry.dispose(); });
    this.models.dispose();
    this.land.dispose();
    this.root.removeFromParent();
    this.turning.removeFromParent();
  }

  private *draw(node: WorldNode, runtime: WorldRuntime, stateKey: string, { site, isSheltered, roofSite }: Surroundings): Steps<Drawn> {
    const writer = new MeshWriter(this.isLight);
    writer.isSheltered = isSheltered;
    writer.part = this.findPart(node.id);
    if (!this.isLight) writer.fine = new MeshWriter();
    let spin: SpinPart | null = null;
    const place = new Matrix4().makeRotationY(toRadians(node.yaw)).setPosition(node.at[0] * M, node.at[1] * M, node.at[2] * M);
    if (node.kind === "prop" && node.tilt) place.multiply(new Matrix4().makeRotationX(toRadians(node.tilt.pitch))).multiply(new Matrix4().makeRotationZ(toRadians(node.tilt.roll)));
    if (node.kind === "prop" && node.model === "millWheel") {
      this.drawNode(writer, node, runtime, site);
      spin = { geometry: writer.build(), place, height: 2.6 * node.scale };
      return { node, stateKey, geometry: weldVertices(new MeshWriter().build()), leaves: [], models: [], spin, chunk: findChunk(node), fine: null, grove: "" };
    }
    writer.within(place, () => (node.kind === "roof" ? drawRoof(writer, node, roofSite) : this.drawNode(writer, node, runtime, site)));
    yield;
    const solid = writer.build();
    yield;
    const fine = writer.fine?.vertexCount ? weldVertices(writer.fine.build()) : null;
    if (fine) yield;
    return { node, stateKey, geometry: weldVertices(solid), leaves: writer.leaves, models: writer.models, spin, chunk: findChunk(node), fine, grove: `leaves ${findChunk(node, GROVE_METERS)}`, findRoofTop: node.kind === "roof" && roofSite ? createRoofTop(node, roofSite.joints) : undefined };
  }

  private drawNode(writer: MeshWriter, node: WorldNode, runtime: WorldRuntime, site: WallSite | null) {
    if (node.kind === "wall" && site) return drawWall(writer, node, runtime, this.findPart, site, this.findSwings(node));
    const fire = this.findFire(node);
    if (fire === "carried") return;
    const picture = node.kind === "block" && this.findPicture(node);
    if (picture === "waiting") return;
    if (picture) return drawPictureBlock(writer, node as BlockNode, picture);
    const isGlowing = fire === "burning" && node.kind === "prop" && node.model === "mushrooms";
    if (!isGlowing) writer.within(new Matrix4().makeRotationX(this.findLean(node)), () => drawNode(writer, node, runtime, this.findSeason(node)));
    if (fire === "burning" && node.kind === "prop") writer.within(new Matrix4().makeScale(...findPropScale(node)), () => (isGlowing ? growMushrooms(writer, createDice(hashText(node.id)), true) : drawPropFlames(writer, node.model, createDice(hashText(node.id)))));
  }

  /// Полумʼя свічника малює сам свічник, коли його світло ввімкнене; вузол світла при ньому лише світить.
  private findFire = ({ id }: WorldNode) => (this.burning.props.has(id) ? "burning" : this.burning.carried.has(id) ? "carried" : "");

  private findPictureKey(node: WorldNode): string {
    const picture = node.kind === "block" && this.findPicture(node);
    return picture ? (picture === "waiting" ? picture : picture.key) : "";
  }

  private findLean = (node: WorldNode) => (node.kind === "prop" && node.model === "saltGrowth" && !node.tilt ? findCrustLean(node, this.ground) : 0);

  private findSwings = (node: WorldNode) => findWallSwings(node, this.last.nodes);

  private findSite(node: WallNode, neighbours: WallNeighbours): WallSite {
    const ground = this.ground.findHeight(node.at[0] * M, node.at[2] * M);
    const site = findWallSite(node, ground === null ? null : ground / M, neighbours);
    /// У печері порода довкола гола, і мох показав би, де стіну поставили руками.
    return this.isUnderground ? { ...site, openSides: [] } : site;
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
    drawn.fine?.dispose();
    this.markStale(drawn);
    const spin = this.spins.get(drawn.node.id);
    if (!spin) return;
    drawn.spin?.geometry.dispose();
    spin.removeFromParent();
    this.spins.delete(drawn.node.id);
  }

  private markStale({ chunk, fine, grove }: Drawn) {
    this.stale.add(chunk);
    if (fine) this.stale.add(grove);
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
    this.turning.add(group);
    this.spins.set(drawn.node.id, group);
  }

  private *mergeChunk(chunk: string): Steps<void> {
    const [geometries, leaves] = [[] as BufferGeometry[], [] as BufferGeometry[]];
    for (const drawn of this.drawn.values()) {
      if (drawn.chunk === chunk) geometries.push(drawn.geometry);
      if (drawn.fine && drawn.grove === chunk) leaves.push(drawn.fine);
    }
    const before = this.chunks.get(chunk);
    const merged = yield* mergeBySteps(leaves.length ? leaves : geometries);
    if (merged && leaves.length) { merged.computeBoundingBox(); shuffleLeaves(merged, leaves.map(countLeaves)); }
    before?.geometry.dispose();
    if (!merged) { before?.removeFromParent(); this.chunks.delete(chunk); return; }
    if (before) { before.geometry = merged; return; }
    const mesh = createMesh(this.materials, merged);
    if (leaves.length) thinByDistance(mesh);
    this.chunks.set(chunk, mesh);
    this.root.add(mesh);
  }
}

const findChunk = (node: WorldNode, meters = CHUNK_METERS) => `${Math.floor((node.at[0] * M) / meters)}:${Math.floor((node.at[2] * M) / meters)}`;

function placeLeaf({ mesh, leaf, turn }: LeafMesh) {
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(leaf.place).multiply(leaf.axis === "y" ? new Matrix4().makeRotationY(turn) : new Matrix4().makeRotationZ(turn));
  mesh.matrixWorldNeedsUpdate = true;
}

function findStateKey(node: WorldNode, runtime: WorldRuntime): string {
  if (node.kind === "wall") return (hasHewnStone(node, runtime) && findPackedModel("fortress-keystone") ? "packed" : "") + node.openings.map((opening) => `${runtime.openings[`${node.id}:${opening.id}`] ?? ""}${isCurtainDrawn(node, opening, runtime) ? "+" : ""}`).join();
  if (node.kind === "prop") { const packed = findPackedModel(node.model); return packed ? `packed ${Object.keys(packed.pieces).length ? runtime.openings[node.id] ?? "" : ""}` : ""; }
  if (node.kind === "hatch") return runtime.openings[node.id] ?? "";
  return node.kind === "light" ? String(runtime.lights[node.id] ?? "") : "";
}

/// Квартал зливається з вузлів, тож після заливки вершини тримає лише відеокарта. Втрата GPU будує сцену наново.
const freeAfterUpload = (attribute: BufferAttribute) => attribute.onUpload(() => { attribute.array = new Float32Array(0); });

/// Кількість вершин усіх стін кварталу відома наперед, тож зливаємо без проміжних масивів.
export const mergeSolids = (geometries: readonly BufferGeometry[]) => finishSteps(mergeBySteps(geometries.map(weldVertices)));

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
  merged.setIndex(freeAfterUpload(new BufferAttribute(joinIndices(geometries), 1)));
  merged.computeBoundingSphere();
  return merged;
}

/// Кути йдуть у тому ж порядку, що й частини: суцільні лишаються підряд.
/// shortcut: без WEBGL_provoking_vertex Metal копіює індекс на кожен виклик (BUG-067), неіндексована гілка — якщо такий пристрій знайдеться.
function joinIndices(geometries: readonly BufferGeometry[]): Uint32Array {
  const joined = new Uint32Array(geometries.reduce((sum, geometry) => sum + geometry.getIndex()!.count, 0));
  let [corner, vertices] = [0, 0];
  for (const geometry of geometries) {
    const { array } = geometry.getIndex()!;
    for (let at = 0; at < array.length; at += 1) joined[corner + at] = array[at] + vertices;
    corner += array.length;
    vertices += geometry.getAttribute("position").count;
  }
  return joined;
}

/// Тон крон іде гаями по 15–25 м: головний ≈70 %, споріднений ≈20 %, акцент ≈10 %.
export function pickSeason(x: number, z: number, isAutumn: boolean): Season {
  const tone = findNoise(x, z, GROVE_SIZE);
  if (tone > 0.54) return isAutumn ? "rust" : "gold";
  if (tone < -0.35) return isAutumn ? "gold" : "olive";
  return isAutumn ? "autumn" : "green";
}

export function drawNode(writer: MeshWriter, node: WorldNode, runtime: WorldRuntime, season: Season) {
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
      return writer.within(new Matrix4().makeScale(...findPropScale(node)), () => findPropDraw(node.model as never)(writer, dice, tint, season, node.scale));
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
