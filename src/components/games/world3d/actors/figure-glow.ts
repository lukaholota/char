import { Mesh, MeshStandardMaterial, type Color, type Object3D } from "three";

/// Та сама програма шейдера: clone() сам не переносить латку.
export function cloneShaderMaterial<M extends MeshStandardMaterial>(material: M): M {
  const { onBeforeCompile, customProgramCacheKey } = material;
  return Object.assign(material.clone(), { onBeforeCompile, customProgramCacheKey });
}

/// Спалах однієї фігури. Матеріали бувають спільні для кількох, тож на цей час сітка бере власну копію: нової компіляції немає.
export class FigureGlow {
  private readonly copies = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  private readonly lit = new Map<Mesh, MeshStandardMaterial>();

  paint(root: Object3D, tint: Color) {
    if (tint.r + tint.g + tint.b <= 0) return this.restore();
    root.traverse((part) => { if (part instanceof Mesh) this.light(part, tint); });
  }

  dispose() {
    this.restore();
    this.copies.forEach((copy) => copy.dispose());
    this.copies.clear();
  }

  private light(part: Mesh, tint: Color) {
    const known = this.lit.get(part);
    const original = known && part.material === this.copies.get(known) ? known : part.material;
    if (!(original instanceof MeshStandardMaterial)) return;
    const copy = this.copies.get(original) ?? cloneShaderMaterial(original);
    this.copies.set(original, copy);
    this.lit.set(part, original);
    copy.emissive.copy(original.emissive).add(tint);
    part.material = copy;
  }

  private restore() {
    this.lit.forEach((original, part) => {
      if (part.material === this.copies.get(original)) part.material = original;
    });
    this.lit.clear();
  }
}
