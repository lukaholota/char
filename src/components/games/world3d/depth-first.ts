import { type GeometryGroup, BufferGeometry, Mesh, type Camera, type Material, type Scene, type WebGLRenderer } from "three";
import type { WorldKind, WorldPass } from "./world-material";

/// Листя, трава й солома мають вирізи, а скеля лягає останньою, тож відеокарта рахує світло кілька разів на піксель. Спершу кладемо саму глибину, тоді колір лише там, де вона збіглася.
export class DepthFirst {
  readonly mesh = new Mesh(new BufferGeometry());
  private readonly passes: Map<Material, { depth: Material; seen: Material }>;

  constructor(materials: Record<WorldKind, Material>, make: (kind: WorldKind, pass: WorldPass) => Material) {
    this.passes = new Map((["solid", "terrain"] as const).map((kind) => {
      const [depth, seen] = [make(kind, "depth"), make(kind, "seen")];
      /// Карта ґрунту й біом одні на всі проходи: aimGround знає лише про основний матеріал.
      [seen.userData, seen.defines] = [materials[kind].userData, materials[kind].defines];
      return [materials[kind], { depth, seen }];
    }));
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    this.mesh.onBeforeRender = (renderer, scene, camera) => this.layDepth(renderer, scene as Scene, camera);
  }

  /// У що вдягти меш, щоб зібрати шейдери до першого кадру.
  readonly looks = (["depth", "seen"] as const).map((pass) => ({ material }: Mesh) =>
    Array.isArray(material) ? material.map((one) => this.passes.get(one)?.[pass] ?? one) : this.passes.get(material)?.[pass]);

  /// Глибина в обох та сама, інший лише колір.
  pair(like: Material, material: Material, seen: Material) {
    this.passes.set(material, { depth: this.passes.get(like)!.depth, seen });
  }

  dispose() {
    for (const { depth, seen } of this.passes.values()) [depth, seen].forEach((material) => material.dispose());
  }

  private layDepth(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    if (scene.overrideMaterial) return;
    for (const item of renderer.renderLists.get(scene, 0).opaque) {
      const pass = this.passes.get(item.material!);
      if (!pass) continue;
      const { object, geometry } = item;
      object.onBeforeRender(renderer, scene, camera, geometry!, pass.depth, null!);
      object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
      renderer.renderBufferDirect(camera, scene, geometry!, pass.depth, object, item.group as unknown as GeometryGroup);
      if (pass.seen.version < item.material!.version) pass.seen.needsUpdate = true;
      item.material = pass.seen;
    }
  }
}
