import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial, Vector3, type Scene } from "three";
import type { AssetLevel } from "@/rules/world3d/assets/limits";
import { pickLevel } from "@/rules/world3d/assets/pick-level";
import type { AssetNode, WorldNode } from "@/rules/world3d/nodes";
import { findAssetSize } from "@/rules/world3d/solids";
import type { WorldStage } from "../world-stage";
import { createModelMaterial } from "./model-material";
import { buildAssetKey, type ModelStore } from "./model-loader";
import { buildStillPieces, type StillPiece } from "./still-pose";

type Place = { matrix: Matrix4; part: number };
type Placed = { node: AssetNode; centre: Vector3; size: number; model: Place; box: Place; level: AssetLevel | null };

const FIRST_LEVEL: AssetLevel = 2;
const WAITING_COLOR = "#7a6247";

/// Розставлені моделі: однакові малюються разом, рівень кожної залежить від відстані, а поки файл у дорозі, на її місці стоїть габарит.
export class PlacedModels {
  private nodes: readonly WorldNode[] | null = null;
  private placed: Placed[] = [];
  private readonly batches = new Map<string, Batch>();
  private readonly boxes: Batch;
  private isStale = false;
  private isGone = false;

  constructor(private readonly stage: WorldStage, private readonly store: ModelStore, private readonly wake: () => void) {
    const material = createModelMaterial(new MeshStandardMaterial({ color: WAITING_COLOR, roughness: 0.85 }), stage.shared);
    this.boxes = new Batch(stage.scene, [{ geometry: new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), material, matrix: new Matrix4(), isOwn: true }]);
  }

  update() {
    const isMoved = this.stage.nodes !== this.nodes;
    if (isMoved) this.collect();
    if (!this.placed.length && !isMoved) return;
    const camera = this.stage.rig.camera.position;
    let isChanged = isMoved || this.isStale;
    for (const placed of this.placed) {
      const level = this.findLevel(placed, camera.distanceTo(placed.centre));
      if (level !== placed.level) [placed.level, isChanged] = [level, true];
    }
    if (!isChanged) return;
    this.fill();
    if (isMoved || this.isStale) this.stage.lamps.refreshShadows();
    this.isStale = false;
  }

  dispose() {
    this.isGone = true;
    this.batches.forEach((batch) => batch.dispose());
    this.boxes.dispose();
    this.boxes.pieces[0].material.dispose();
  }

  private collect() {
    this.nodes = this.stage.nodes;
    const known = new Map(this.placed.map(({ node, level }) => [node.id, { node, level }]));
    this.placed = this.nodes.filter((node): node is AssetNode => node.kind === "asset").map((node) => {
      const before = known.get(node.id);
      return { ...this.place(node), level: before && buildAssetKey(before.node) === buildAssetKey(node) ? before.level : null };
    });
  }

  private place(node: AssetNode): Omit<Placed, "level"> {
    const [width, height, depth] = findAssetSize(node).map((side) => side / 1000);
    const at = new Vector3(...node.at).divideScalar(1000);
    const stand = new Matrix4().makeRotationY(MathUtils.degToRad(node.yaw)).setPosition(at);
    const part = this.stage.world.findPart(node.id);
    return {
      node, centre: at.clone().setY(at.y + height / 2), size: Math.max(width, height, depth),
      model: { part, matrix: stand.clone().scale(new Vector3().setScalar(node.scale)) }, box: { part, matrix: stand.scale(new Vector3(width, height, depth)) },
    };
  }

  /// Спершу приходить найлегший рівень; далі показуємо найближчий до потрібного з тих, що вже є.
  private findLevel({ node, size, level }: Placed, distance: number): AssetLevel | null {
    const wanted = pickLevel(distance, size, level, this.stage.quality === "light");
    const has = (one: AssetLevel) => !!this.batches.get(`${buildAssetKey(node)}:${one}`)?.isReady;
    if (has(wanted)) return wanted;
    this.ask(node, has(FIRST_LEVEL) ? wanted : FIRST_LEVEL);
    return ([0, 1, 2] as const).filter(has).sort((one, other) => Math.abs(one - wanted) - Math.abs(other - wanted))[0] ?? null;
  }

  private ask(node: AssetNode, level: AssetLevel) {
    const key = `${buildAssetKey(node)}:${level}`;
    if (this.batches.has(key)) return;
    const { scene } = this.stage;
    const batch = new Batch(scene, null);
    this.batches.set(key, batch);
    this.store.load(node, level).then(async (model) => {
      if (this.isGone) return;
      batch.build(buildStillPieces(model));
      await this.stage.settle();
      if (this.isGone) return;
      batch.isReady = true;
      this.isStale = true;
      this.wake();
    }).catch((error: unknown) => {
      if (!this.isGone) console.warn("Модель у сцені лишилась габаритом", key, error);
    });
  }

  private fill() {
    const [byBatch, waiting] = [new Map<string, Place[]>(), [] as Place[]];
    for (const { node, level, model, box } of this.placed) {
      if (level === null) waiting.push(box);
      else byBatch.set(`${buildAssetKey(node)}:${level}`, [...(byBatch.get(`${buildAssetKey(node)}:${level}`) ?? []), model]);
    }
    this.batches.forEach((batch, key) => batch.isReady && batch.show(byBatch.get(key) ?? []));
    this.boxes.show(waiting);
  }
}

/// Усі копії одного рівня однієї моделі. Номер частини світу їде в instanceColor: за ним шейдер знає, чи поверх розтято.
class Batch {
  pieces: readonly StillPiece[] = [];
  isReady = false;
  private meshes: InstancedMesh[] = [];
  private room = 0;

  constructor(private readonly scene: Scene, pieces: readonly StillPiece[] | null) {
    if (pieces) this.build(pieces);
  }

  build(pieces: readonly StillPiece[]) {
    this.pieces = pieces;
    this.grow(1);
  }

  show(places: readonly Place[]) {
    if (places.length > this.room) this.grow(places.length * 2);
    this.meshes.forEach((mesh, at) => {
      places.forEach(({ matrix, part }, index) => {
        mesh.setMatrixAt(index, matrix.clone().multiply(this.pieces[at].matrix));
        mesh.instanceColor!.setX(index, part);
      });
      mesh.count = places.length;
      mesh.visible = places.length > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
      if (places.length) mesh.computeBoundingSphere();
    });
  }

  dispose() {
    this.clear();
    this.pieces.forEach(({ geometry, isOwn }) => isOwn && geometry.dispose());
  }

  private grow(room: number) {
    this.clear();
    this.room = room;
    this.meshes = this.pieces.map(({ geometry, material }) => {
      const mesh = new InstancedMesh(geometry, material, room);
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3);
      [mesh.castShadow, mesh.receiveShadow, mesh.visible] = [true, true, false];
      return mesh;
    });
    if (this.meshes.length) this.scene.add(...this.meshes);
  }

  private clear() {
    this.meshes.forEach((mesh) => mesh.removeFromParent().dispose());
    this.meshes = [];
  }
}
