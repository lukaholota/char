import { DataTexture, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NearestFilter, RGBAFormat, Sphere, Vector3, type Texture } from "three";
import type { SharedUniforms } from "../world-material";
import { createCoatMaterial, createHideMaterial, createHerdShadows, HERD_FACTS } from "./creature-material";
import type { CreatureMold, Detail, Layer } from "./creature-pack";

/// Рядок текстури: по три тексели на кістку, далі барвники й настрій цієї істоти.
export type Member = { row: number; detail: Detail; spot: Vector3; reach: number; isShown: () => boolean };

const LAYERS: readonly Layer[] = ["b", "c"];

/// Усі істоти однієї моделі: спільна сітка, один виклик малювання на шар, рух кожної — у своєму рядку текстури.
export class Herd extends Group {
  readonly width: number;
  rows = new Float32Array(0);
  private capacity = 0;
  private readonly members = new Set<Member>();
  private readonly free: number[] = [];
  private readonly meshes: { detail: Detail; mesh: Mesh<InstancedBufferGeometry> }[] = [];
  private readonly uniforms: { uRows: { value: DataTexture | null }; uStep: { value: number }; uBones: { value: number }; uStrands: { value: Texture | null } };
  private readonly materials;
  private readonly shadows;
  private isDisposed = false;

  constructor(readonly mold: CreatureMold, shared: SharedUniforms, strands: Texture) {
    super();
    this.width = mold.facts.bones.length * 3 + HERD_FACTS;
    this.uniforms = { uRows: { value: null }, uStep: { value: mold.facts.step }, uBones: { value: mold.facts.bones.length }, uStrands: { value: strands } };
    this.materials = { b: createHideMaterial(shared, this.uniforms), c: createCoatMaterial(shared, this.uniforms) };
    this.shadows = createHerdShadows(this.uniforms);
    this.matrixAutoUpdate = false;
    this.grow(8);
    for (const detail of [1, 2] as const) this.addDetail(detail);
    void mold.loadNear?.().then((shapes) => {
      if (this.isDisposed) return Object.values(shapes).forEach((shape) => shape.dispose());
      mold.shapes[0] = shapes;
      this.addDetail(0);
    }).catch((error) => console.warn(error));
    mold.loadNear = null;
  }

  join(isShown: () => boolean): Member {
    if (!this.free.length) this.grow(this.capacity * 2);
    const member: Member = { row: this.free.shift()!, detail: 2, spot: new Vector3(), reach: 1, isShown };
    this.members.add(member);
    return member;
  }

  leave(member: Member) {
    if (this.members.delete(member)) this.free.unshift(member.row);
  }

  get size() {
    return this.members.size;
  }

  /// Стадо збирається перед самим кадром, коли всі істоти вже записали рух і видимість.
  override updateMatrixWorld(force?: boolean) {
    this.gather();
    super.updateMatrixWorld(force);
  }

  dispose() {
    this.isDisposed = true;
    this.removeFromParent();
    this.meshes.forEach(({ mesh }) => mesh.geometry.dispose());
    Object.values(this.mold.shapes).forEach((shapes) => Object.values(shapes).forEach((shape) => shape.dispose()));
    [this.materials.b, this.materials.c, this.shadows.depth, this.shadows.distance].forEach((material) => material.dispose());
    this.uniforms.uRows.value?.dispose();
  }

  private gather() {
    const shown = [...this.members].filter((member) => member.isShown());
    const hasNear = this.meshes.some(({ detail }) => detail === 0);
    for (const { detail, mesh } of this.meshes) {
      const present = shown.filter((member) => Math.max(member.detail, hasNear ? 0 : 1) === detail);
      const rows = mesh.geometry.attributes.row as InstancedBufferAttribute;
      present.forEach((member, at) => rows.setX(at, member.row));
      rows.needsUpdate = present.length > 0;
      mesh.geometry.instanceCount = present.length;
      mesh.visible = present.length > 0;
      if (present.length) coverMembers(mesh.geometry.boundingSphere!, present);
    }
    if (shown.length) this.uniforms.uRows.value!.needsUpdate = true;
  }

  private addDetail(detail: Detail) {
    for (const layer of LAYERS) {
      const shape = this.mold.shapes[detail]?.[layer];
      if (!shape) continue;
      const geometry = new InstancedBufferGeometry();
      Object.entries(shape.attributes).forEach(([name, values]) => geometry.setAttribute(name, values));
      geometry.setIndex(shape.index);
      geometry.setAttribute("row", new InstancedBufferAttribute(new Float32Array(this.capacity), 1));
      geometry.instanceCount = 0;
      geometry.boundingSphere = new Sphere();
      const mesh = new Mesh(geometry, this.materials[layer]);
      Object.assign(mesh, { castShadow: layer === "b", receiveShadow: true, customDepthMaterial: this.shadows.depth, customDistanceMaterial: this.shadows.distance, matrixAutoUpdate: false });
      this.meshes.push({ detail, mesh });
      this.add(mesh);
    }
  }

  private grow(capacity: number) {
    const rows = new Float32Array(this.width * 4 * capacity);
    rows.set(this.rows);
    for (let row = this.capacity; row < capacity; row += 1) this.free.push(row);
    this.uniforms.uRows.value?.dispose();
    [this.rows, this.capacity] = [rows, capacity];
    const texture = new DataTexture(rows, this.width, capacity, RGBAFormat, FloatType);
    [texture.minFilter, texture.magFilter] = [NearestFilter, NearestFilter];
    this.uniforms.uRows.value = texture;
    this.meshes.forEach(({ mesh }) => mesh.geometry.setAttribute("row", new InstancedBufferAttribute(new Float32Array(capacity), 1)));
  }
}

function coverMembers(sphere: Sphere, members: readonly Member[]) {
  sphere.center.set(0, 0, 0);
  members.forEach(({ spot }) => sphere.center.addScaledVector(spot, 1 / members.length));
  sphere.radius = Math.max(...members.map(({ spot, reach }) => spot.distanceTo(sphere.center) + reach));
}

/// Матриця лежить рядками: так на кістку вистачає трьох текселів.
export function writeBone(rows: Float32Array, at: number, { elements: e }: Matrix4) {
  for (let line = 0; line < 3; line += 1) for (let column = 0; column < 4; column += 1) rows[at + line * 4 + column] = e[column * 4 + line];
}
