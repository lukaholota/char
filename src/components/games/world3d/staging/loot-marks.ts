import { InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3, type BufferGeometry, type Material } from "three";
import { LOOT_SHOWN_LIMIT, type LootView } from "@/rules/world3d/loot";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldSpace } from "@/rules/world3d/space";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import { LootModels } from "./loot-models";

const RING = { inner: 0.34, outer: 0.4, lift: 0.03, color: "#ffe2a0" };
const TILT = 2.4;
/// Річ ледь над землею: інакше її спід мерехтить крізь підлогу.
const LIFT_MM = 8;
const FEEL_MM = 250;
const UP = new Vector3(0, 1, 0);
const UNIT = new Vector3(1, 1, 1);

type Kit = Pick<WorldContext, "stage" | "hud" | "wake">;

export const openLootMarks = (context: Kit): WorldExtension => new LootMarks(context);

/// Речі, що лежать просто неба. Вміст скринь у світі не видно: про нього каже картка.
class LootMarks implements WorldExtension {
  private readonly models: LootModels;
  private readonly things = new Map<number, Mesh<BufferGeometry, Material>>();
  private readonly rings: InstancedMesh<BufferGeometry, Material>;
  private lying: readonly LootView[] = [];
  private shown = "";
  private ground: WorldSpace | null = null;

  constructor(private readonly context: Kit) {
    const { inner, outer, lift, color } = RING;
    this.models = new LootModels(context.stage, this.repaint);
    this.rings = new InstancedMesh(new RingGeometry(inner, outer, 32).rotateX(-Math.PI / 2).translate(0, lift, 0), new MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }), LOOT_SHOWN_LIMIT);
    Object.assign(this.rings, { frustumCulled: false, count: 0 });
    context.stage.scene.add(this.rings);
  }

  showWorld({ loot }: WorldSnapshot) {
    this.lying = loot.items.filter(({ nodeId }) => nodeId === null);
    this.context.wake();
  }

  /// Зрізаний поверх ховає і речі на ньому.
  update(): boolean {
    const { stage: { cutaway, space }, hud } = this.context;
    if (hud.getState().phase !== "ready") return false;
    // shortcut: понад межу річ не малюємо, хоча взяти її можна; таке буває, лише коли майстер ховає покладене героями, а вони кладуть ще.
    const seen = this.lying.filter(({ at: [x, y, z] }) => !cutaway.isPointHidden([x, y + 100, z])).slice(0, LOOT_SHOWN_LIMIT);
    const key = JSON.stringify(seen.map(({ id, at, shape }) => [id, at, shape]));
    if (key === this.shown && space === this.ground) return false;
    [this.shown, this.ground] = [key, space];
    this.place(seen);
    return true;
  }

  dispose() {
    this.things.forEach((thing) => thing.removeFromParent());
    this.models.dispose();
    this.rings.removeFromParent();
    this.rings.geometry.dispose();
    this.rings.material.dispose();
    this.rings.dispose();
  }

  private readonly repaint = () => {
    this.shown = "";
    this.context.wake();
  };

  private place(items: readonly LootView[]) {
    const { stage } = this.context;
    const kept = new Set(items.map(({ id }) => id));
    this.things.forEach((thing, id) => {
      if (kept.has(id)) return;
      thing.removeFromParent();
      this.things.delete(id);
    });
    items.forEach((item, index) => {
      const lie = findLie(item, stage.space);
      Object.assign(this.findThing(item.id), this.models.find(item.shape)).matrix.copy(lie);
      this.rings.setMatrixAt(index, lie);
    });
    this.rings.count = items.length;
    this.rings.instanceMatrix.needsUpdate = true;
    stage.lamps.refreshShadows();
  }

  // shortcut: кожна річ — окремий виклик малювання; звести однакові в пачку, коли на землі лежатимуть десятки в кадрі.
  private findThing(id: number): Mesh<BufferGeometry, Material> {
    const known = this.things.get(id);
    if (known) return known;
    const { depth, distance } = this.context.stage.materials.shadows;
    const thing = Object.assign(new Mesh<BufferGeometry, Material>(), { name: `loot-${id}`, matrixAutoUpdate: false, castShadow: true, receiveShadow: true, customDepthMaterial: depth, customDistanceMaterial: distance });
    this.things.set(id, thing);
    this.context.stage.scene.add(thing);
    return thing;
  }
}

/// Річ лягає за нахилом землі під собою, а в ямці спирається на її краї.
function findLie({ id, at: [x, y, z] }: LootView, space: Pick<WorldSpace, "findSurfaceNear">): Matrix4 {
  const feel = (dx: number, dz: number) => space.findSurfaceNear([x + dx, y, z + dz], FEEL_MM)?.y ?? y;
  const [left, right, back, front] = [feel(-FEEL_MM, 0), feel(FEEL_MM, 0), feel(0, -FEEL_MM), feel(0, FEEL_MM)];
  const slope = new Vector3(left - right, 2 * FEEL_MM, back - front).normalize();
  const turn = new Quaternion().setFromUnitVectors(UP, slope).multiply(new Quaternion().setFromAxisAngle(UP, id * TILT));
  const level = Math.max(y, (left + right) / 2, (back + front) / 2) + LIFT_MM;
  return new Matrix4().compose(new Vector3(x, level, z).divideScalar(1000), turn, UNIT);
}
