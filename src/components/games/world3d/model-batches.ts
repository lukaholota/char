import { BufferGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3 } from "three";
import type { AssetLevel } from "@/rules/world3d/assets/limits";
import { pickLevel } from "@/rules/world3d/assets/pick-level";
import type { ModelLevels, ModelPiece, PackedModel } from "./assets/model-pack";
import { MeshWriter, type PlacedModel, type Tint } from "./mesh-writer";
import { markStoneSides } from "./stone-sides";
import type { WorldMaterials } from "./world-mesh";

/// Невеликий світ цілком лягає в одну клітинку, а в просторому далекі клітинки відсікає камера.
const CELL_METERS = 64;
const LEVEL_STEP_METERS = 0.5;
const SMALLEST_ROOM = 8;
/// Матеріал світу один на всіх, тож копії малюємо гуртом після стін: інакше шейдер перемикався б на кожному меші.
const AFTER_WALLS = 1;

type Hinge = { piece: ModelPiece; stand: Matrix4; turn: number; goal: number };
type Copy = { levels: ModelLevels; cell: string; centre: Vector3; size: number; matrix: Matrix4; part: number; tint: number; moss: number; dry: number; isFlush: boolean; level: AssetLevel | null; hinge: Hinge | null };
type Batch = { mesh: InstancedMesh; copies: Set<Copy>; isStale: boolean };

/// Стулка наздоганяє свій кут однаково в дверях і в кришці скрині.
export const easeTurn = (turn: number, goal: number, seconds: number) => turn + Math.sign(goal - turn) * Math.min(Math.abs(goal - turn), seconds * (1.2 + Math.abs(goal - turn) * 2.6));
export const isTurning = (turn: number, goal: number) => Math.abs(goal - turn) >= 0.002;

/// Барва копії відносно фарби моделі: по 8 біт на канал, 64 — без змін. Корінь, бо й вершина тримає корінь тону.
export function packTint(tint: Tint | null, dye: Tint | null): number {
  const share = (channel: number) => (tint && dye ? Math.min(255, Math.round(Math.sqrt(tint[channel] / Math.max(0.001, dye[channel])) * 64)) : 64);
  return share(0) * 65536 + share(1) * 256 + share(2);
}

/// Готові моделі світу: сітка кожної лежить у памʼяті раз, а однакові копії малюються одним викликом.
export class ModelBatches {
  readonly root = new Group();
  private readonly owned = new Map<string, Copy[]>();
  private readonly batches = new Map<string, Batch>();
  private readonly turning = new Set<Copy>();
  private readonly aimedAt = new Vector3(Infinity, 0, 0);
  private isMoved = false;

  constructor(private readonly materials: WorldMaterials, private readonly isLight: boolean) {
    /// Порожній гурт збирає шейдери копій разом з рештою світу, ще до першого файлу моделей.
    this.root.add(this.createMesh(new MeshWriter().build(), 1));
  }

  place(owner: string, models: readonly PlacedModel[], isOpen: boolean) {
    const before = this.owned.get(owner) ?? [];
    const copies = models.flatMap(({ model, ...placed }) => [
      createCopy(model, model.levels, placed, null),
      ...Object.values(model.pieces).map((piece) => createCopy(model, piece.levels, placed, { piece, stand: placed.place.clone().multiply(new Matrix4().makeTranslation(piece.pivot)), turn: isOpen ? piece.limit : 0, goal: isOpen ? piece.limit : 0 })),
    ]);
    copies.forEach((copy, index) => {
      const known = before[index];
      if (known?.levels === copy.levels) { copy.level = known.level; if (known.hinge && copy.hinge) copy.hinge.turn = known.hinge.turn; }
      if (copy.hinge) this.turn(copy, copy.hinge);
    });
    this.remove(owner);
    if (!copies.length) return;
    this.owned.set(owner, copies);
    this.isMoved = true;
  }

  /// Приїхав докладніший рівень: копії обирають свій знову.
  chooseAgain() {
    this.isMoved = true;
  }

  remove(owner: string) {
    for (const copy of this.owned.get(owner) ?? []) { this.leave(copy); this.turning.delete(copy); }
    this.owned.delete(owner);
  }

  /// Повертає true, лише поки рухається кришка: зміна рівня тіней не чіпає.
  animate(seconds: number, eye: Vector3): boolean {
    const isTurningNow = this.turning.size > 0;
    for (const copy of this.turning) {
      copy.hinge!.turn = easeTurn(copy.hinge!.turn, copy.hinge!.goal, seconds);
      this.turn(copy, copy.hinge!);
      const batch = this.findBatch(copy);
      if (batch) batch.isStale = true;
    }
    if (this.isMoved || this.aimedAt.distanceTo(eye) > LEVEL_STEP_METERS) this.chooseLevels(eye);
    this.batches.forEach((batch) => batch.isStale && this.fill(batch));
    return isTurningNow;
  }

  /// Сітки моделей живуть довше за полотно, але буфери на відеокарті належать йому.
  dispose() {
    this.batches.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.dispose(); });
    (this.root.children[0] as InstancedMesh).geometry.dispose();
    (this.root.children[0] as InstancedMesh).dispose();
    this.root.clear();
  }

  private turn(copy: Copy, { piece, stand, turn, goal }: Hinge) {
    copy.matrix.copy(stand).multiply(TURNS[piece.axis](turn));
    if (isTurning(turn, goal)) this.turning.add(copy);
    else this.turning.delete(copy);
  }

  private chooseLevels(eye: Vector3) {
    this.isMoved = false;
    this.aimedAt.copy(eye);
    this.owned.forEach((copies) => copies.forEach((copy) => {
      const level = pickLevel(eye.distanceTo(copy.centre), copy.size, copy.level, this.isLight || !copy.levels[0]);
      if (level === copy.level && this.findBatch(copy)?.copies.has(copy)) return;
      this.leave(copy);
      copy.level = level;
      this.join(copy);
    }));
  }

  private findBatch = (copy: Copy) => (copy.level === null ? undefined : this.batches.get(findBatchKey(copy)));

  private join(copy: Copy) {
    const geometry = copy.levels[copy.level!]!;
    const batch = this.findBatch(copy) ?? { mesh: this.createMesh(geometry, SMALLEST_ROOM, !copy.isFlush), copies: new Set<Copy>(), isStale: true };
    if (!batch.mesh.parent) { this.batches.set(findBatchKey(copy), batch); this.root.add(batch.mesh); }
    batch.copies.add(copy);
    batch.isStale = true;
  }

  private leave(copy: Copy) {
    const batch = this.findBatch(copy);
    if (batch?.copies.delete(copy)) batch.isStale = true;
  }

  private fill(batch: Batch) {
    if (batch.copies.size > batch.mesh.instanceMatrix.count) this.grow(batch);
    const { mesh, copies } = batch;
    const sprigs = mesh.geometry.getAttribute("sprig") as InstancedBufferAttribute;
    let at = 0;
    for (const { matrix, part, tint, moss, dry } of copies) {
      mesh.setMatrixAt(at, matrix);
      sprigs.setXYZW(at, part, tint, -moss, dry - 2);
      at += 1;
    }
    mesh.count = at;
    mesh.visible = at > 0;
    mesh.instanceMatrix.needsUpdate = sprigs.needsUpdate = true;
    if (at) mesh.computeBoundingSphere();
    batch.isStale = false;
  }

  private grow(batch: Batch) {
    const next = this.createMesh(batch.mesh.geometry, batch.copies.size * 2, batch.mesh.castShadow);
    batch.mesh.removeFromParent();
    batch.mesh.dispose();
    batch.mesh = next;
    this.root.add(next);
  }

  private createMesh(geometry: BufferGeometry, room: number, castShadow = true): InstancedMesh {
    const shared = new BufferGeometry().setIndex(geometry.getIndex());
    Object.assign(shared.attributes, markStoneSides(geometry).attributes, { sprig: new InstancedBufferAttribute(new Float32Array(room * 4), 4) });
    const mesh = new InstancedMesh(shared, this.materials.solid, room);
    mesh.count = 0;
    mesh.renderOrder = AFTER_WALLS;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = this.materials.shadows.depth;
    mesh.customDistanceMaterial = this.materials.shadows.distance;
    return mesh;
  }
}

const TURNS = {
  x: (turn: number) => new Matrix4().makeRotationX(turn),
  y: (turn: number) => new Matrix4().makeRotationY(turn),
  z: (turn: number) => new Matrix4().makeRotationZ(turn),
};

const findBatchKey = ({ levels, level, cell, isFlush }: Copy) => `${levels[level!]!.id}@${cell}${isFlush ? "-" : ""}`;

function createCopy({ size, middle, dye }: PackedModel, levels: ModelLevels, { place, part, tint, moss, dry, isFlush }: Omit<PlacedModel, "model">, hinge: Hinge | null): Copy {
  const centre = middle.clone().applyMatrix4(place);
  const cell = [centre.x, centre.z].map((value) => Math.round(value / CELL_METERS)).join(":");
  return { levels, cell, centre, size: Math.max(...size.clone().multiply(new Vector3().setFromMatrixScale(place))), matrix: place.clone(), part, tint: packTint(tint, dye), moss, dry, isFlush, level: null, hinge };
}
