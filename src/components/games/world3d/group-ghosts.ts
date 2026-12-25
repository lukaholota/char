import { Group, InstancedMesh, LatheGeometry, Matrix4, MeshBasicMaterial, RingGeometry, Vector2, type BufferGeometry, type Material } from "three";
import { GROUP_LIMIT } from "@/rules/world3d/protocol";
import type { Body } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

export type Standing = { at: Vec3Mm; body: Body };

const COLOR = "#ffe2a0";
const LIFT = 0.06;
/// Обрис людини навколо осі: плащ, плечі, шия, голова — у частках радіуса й зросту.
const FIGURE = [[0.62, 0.02], [0.46, 0.5], [0.6, 0.76], [0.52, 0.82], [0.2, 0.85], [0.3, 0.9], [0.3, 0.95], [0.18, 0.99], [0, 1]];
/// Як і шлях — над плівкою туману.
const ORDER = 37;

/// Кого взято до загону (кільця під ногами) і де кожен стане (тіні в повний зріст).
export class GroupGhosts {
  readonly root = new Group();
  private readonly members = this.addSet(new RingGeometry(0.94, 1.12, 40).rotateX(-Math.PI / 2).translate(0, LIFT, 0), 0.95);
  private readonly places = this.addSet(new RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2).translate(0, LIFT, 0), 0.9);
  private readonly bodies = this.addSet(new LatheGeometry(FIGURE.map(([radius, height]) => new Vector2(radius, height)), 20), 0.42);

  show(members: readonly Standing[], places: readonly Standing[]) {
    place(this.members, members);
    place(this.places, places);
    place(this.bodies, places);
  }

  dispose() {
    for (const set of [this.members, this.places, this.bodies]) {
      set.geometry.dispose();
      set.material.dispose();
      set.dispose();
    }
    this.root.removeFromParent();
  }

  private addSet(geometry: BufferGeometry, opacity: number): InstancedMesh<BufferGeometry, Material> {
    const set = new InstancedMesh(geometry, new MeshBasicMaterial({ color: COLOR, transparent: true, opacity, depthWrite: false }), GROUP_LIMIT);
    set.frustumCulled = false;
    set.renderOrder = ORDER;
    set.count = 0;
    this.root.add(set);
    return set;
  }
}

function place(set: InstancedMesh, standings: readonly Standing[]) {
  set.count = standings.length;
  standings.forEach(({ at: [x, y, z], body }, index) => {
    const radius = body.radius / 1000;
    set.setMatrixAt(index, new Matrix4().makeScale(radius, body.height / 1000, radius).setPosition(x / 1000, y / 1000, z / 1000));
  });
  set.instanceMatrix.needsUpdate = true;
}
