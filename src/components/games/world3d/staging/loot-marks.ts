import { BoxGeometry, ConeGeometry, CylinderGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, Quaternion, RingGeometry, SphereGeometry, Vector3, type BufferGeometry, type Material } from "three";
import { LOOT_SHOWN_LIMIT, type LootLook, type LootView } from "@/rules/world3d/loot";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldContext, WorldExtension } from "../session/world-extension";

const SHAPES: Record<LootLook, { color: string; build(): BufferGeometry }> = {
  bundle: { color: "#a9835a", build: () => new SphereGeometry(0.2, 12, 8).scale(1, 0.72, 1).translate(0, 0.14, 0) },
  weapon: { color: "#c3ccd6", build: () => new ConeGeometry(0.06, 1, 4).rotateZ(Math.PI / 2).translate(0, 0.06, 0) },
  armor: { color: "#8d99a8", build: () => new BoxGeometry(0.44, 0.24, 0.32).translate(0, 0.12, 0) },
  potion: { color: "#d2506a", build: () => new CylinderGeometry(0.05, 0.1, 0.26, 12).translate(0, 0.13, 0) },
  scroll: { color: "#e6d6ac", build: () => new CylinderGeometry(0.05, 0.05, 0.4, 10).rotateZ(Math.PI / 2).translate(0, 0.05, 0) },
  jewel: { color: "#f2c14e", build: () => new OctahedronGeometry(0.1).translate(0, 0.1, 0) },
};
const RING = { inner: 0.34, outer: 0.4, lift: 0.03, color: "#ffe2a0" };
const TILT = 2.4;
const UNIT = new Vector3(1, 1, 1);

export const openLootMarks = (context: Pick<WorldContext, "stage" | "wake">): WorldExtension => new LootMarks(context);

/// Речі, що лежать просто неба. Вміст скринь у світі не видно: про нього каже картка.
class LootMarks implements WorldExtension {
  private readonly sets = new Map<LootLook, InstancedMesh<BufferGeometry, Material>>();
  private readonly rings: InstancedMesh<BufferGeometry, Material>;
  private lying: readonly LootView[] = [];
  private shown = "";

  constructor(private readonly context: Pick<WorldContext, "stage" | "wake">) {
    const { inner, outer, lift, color } = RING;
    this.rings = this.addSet(new RingGeometry(inner, outer, 32).rotateX(-Math.PI / 2).translate(0, lift, 0), new MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }));
  }

  showWorld({ loot }: WorldSnapshot) {
    this.lying = loot.items.filter(({ nodeId }) => nodeId === null);
    this.context.wake();
  }

  /// Зрізаний поверх ховає і речі на ньому.
  update(): boolean {
    const { cutaway } = this.context.stage;
    const seen = this.lying.filter(({ at: [x, y, z] }) => !cutaway.isPointHidden([x, y + 100, z]));
    const key = JSON.stringify(seen.map(({ id, at, look }) => [id, at, look]));
    if (key === this.shown) return false;
    this.shown = key;
    (Object.keys(SHAPES) as LootLook[]).forEach((look) => this.place(look, seen.filter((item) => item.look === look)));
    fill(this.rings, seen);
    return true;
  }

  dispose() {
    for (const set of [this.rings, ...this.sets.values()]) {
      set.removeFromParent();
      set.geometry.dispose();
      set.material.dispose();
      set.dispose();
    }
  }

  private place(look: LootLook, items: readonly LootView[]) {
    const { build, color } = SHAPES[look];
    const set = this.sets.get(look) ?? (items.length ? this.addSet(build(), new MeshStandardMaterial({ color, roughness: 0.7 })) : null);
    if (!set) return;
    this.sets.set(look, set);
    fill(set, items);
  }

  private addSet(geometry: BufferGeometry, material: Material): InstancedMesh<BufferGeometry, Material> {
    const set = new InstancedMesh(geometry, material, LOOT_SHOWN_LIMIT);
    set.frustumCulled = false;
    set.count = 0;
    this.context.stage.scene.add(set);
    return set;
  }
}

function fill(set: InstancedMesh, items: readonly LootView[]) {
  // shortcut: понад межу річ не малюємо, хоча взяти її можна; таке буває, лише коли майстер ховає покладене героями, а вони кладуть ще.
  const drawn = items.slice(0, LOOT_SHOWN_LIMIT);
  set.count = drawn.length;
  drawn.forEach(({ id, at: [x, y, z] }, index) => set.setMatrixAt(index, new Matrix4().compose(new Vector3(x, y, z).divideScalar(1000), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), id * TILT), UNIT)));
  set.instanceMatrix.needsUpdate = true;
}
