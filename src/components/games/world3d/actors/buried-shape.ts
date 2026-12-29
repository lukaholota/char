import { Color, GreaterDepth, Group, InstancedBufferGeometry, Material, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3, type Object3D } from "three";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { WorldStage } from "../world-stage";
import type { CrewActor } from "./actor-crew";

/// Не золото його кільця: на освітленому камені й осінньому листі воно губиться.
const TONE = new Color("#a78bfa");
/// Після землі й каміння, але до самого героя: видима його частина лягає поверх власного обрису.
const [SHAPE_ORDER, BODY_ORDER] = [2, 3];
const CHEST_SHARE = 0.65;

/// Свій герой, якого від камери закрила земля чи міст, просвічує крізь них рівним тоном.
/// Матеріал — копія його ж матеріалу: інша лише глибина й колір, тож нової програми немає.
export class BuriedShape {
  private readonly root = new Group();
  private readonly copies = new Map<Mesh, Mesh>();
  private readonly materials = new Map<Material, Material>();

  constructor(private readonly figure: Object3D, scene: Object3D) {
    scene.add(this.root);
  }

  get isShown() {
    return this.root.visible;
  }

  show(isBuried: boolean) {
    this.root.visible = isBuried;
    if (!isBuried) return this.lift();
    const seen = new Set<Mesh>();
    this.figure.traverseVisible((part) => {
      if (!isSolidBody(part)) return;
      seen.add(part);
      const copy = this.copies.get(part) ?? this.copyBody(part);
      copy.layers.mask = part.layers.mask;
    });
    /// Герой змінив деталізацію чи сховав річ.
    this.copies.forEach((copy, part) => { copy.visible = seen.has(part); });
    this.figure.traverse((part) => { if (part instanceof Mesh && !part.material.transparent) part.renderOrder = BODY_ORDER; });
  }

  dispose() {
    this.lift();
    this.materials.forEach((material) => material.dispose());
    this.root.removeFromParent();
  }

  private lift() {
    if (!this.copies.size) return;
    this.copies.clear();
    this.root.clear();
    this.figure.traverse((part) => { if (part.renderOrder === BODY_ORDER) part.renderOrder = 0; });
  }

  private copyBody(body: Mesh<Mesh["geometry"], MeshStandardMaterial>): Mesh {
    const material = this.materials.get(body.material) ?? copyMaterial(body.material);
    this.materials.set(body.material, material);
    const copy = body instanceof SkinnedMesh ? new SkinnedMesh(body.geometry, material) : new Mesh(body.geometry, material);
    if (copy instanceof SkinnedMesh && body instanceof SkinnedMesh) {
      copy.bindMode = body.bindMode;
      copy.bind(body.skeleton, body.bindMatrix);
      copy.boundingSphere = body.boundingSphere;
    }
    if (body.morphTargetInfluences) copy.morphTargetInfluences = body.morphTargetInfluences;
    Object.assign(copy, { matrixWorld: body.matrixWorld, matrixWorldAutoUpdate: false, matrixAutoUpdate: false, frustumCulled: false, receiveShadow: body.receiveShadow, renderOrder: SHAPE_ORDER });
    this.copies.set(body, copy);
    this.root.add(copy);
    return copy;
  }
}

export function isBuried({ spot, figure }: Pick<CrewActor, "spot" | "figure">, eye: Vector3, { space, cutaway, nodes }: Pick<WorldStage, "space" | "cutaway" | "nodes">): boolean {
  if (cutaway.isWhole) return false;
  const [chest, from] = [toMm(spot, figure.height * CHEST_SHARE), toMm(eye)];
  const open = cutaway.skipRock(from, chest);
  /// Погляд упирається в зріз скелі: далі вона ціла.
  if (open === chest) return true;
  const hit = space.findRayHit(chest, open, cutaway.findTopLimit);
  return hit !== null && nodes.some(({ id, kind }) => id === hit.supportId && (kind === "terrain" || kind === "bridge"));
}

const toMm = ({ x, y, z }: Vector3, lift = 0): Vec3Mm => [x * 1000, (y + lift) * 1000, z * 1000];

/// Волосся — тисячі прозорих по краях стрічок: в обрисі їх не видно, а коштують вони більше за все тіло.
const isSolidBody = (part: Object3D): part is Mesh<Mesh["geometry"], MeshStandardMaterial> =>
  part instanceof Mesh && part.material instanceof MeshStandardMaterial && !part.material.transparent && !(part.geometry instanceof InstancedBufferGeometry);

function copyMaterial(material: MeshStandardMaterial): MeshStandardMaterial {
  const { onBeforeCompile, customProgramCacheKey } = material;
  return Object.assign(material.clone(), { onBeforeCompile, customProgramCacheKey, depthFunc: GreaterDepth, depthWrite: false, color: new Color(0), emissive: TONE.clone() });
}
