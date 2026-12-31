import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type BufferGeometry, type ShaderMaterialParameters } from "three";

type Pass = ShaderMaterialParameters & { shape: BufferGeometry; order: number };
export type Four = readonly [number, number, number, number];

/// Запас однакових частинок по колу: показ займає вільні місця, рух рахує відеокарта за часом народження.
export class InstancedLayer<Name extends string> {
  readonly meshes: Mesh<InstancedBufferGeometry, ShaderMaterial>[];
  private readonly buffers: [Name, InstancedBufferAttribute][];
  /// Чий показ зараз ставлять; 0 — нічий.
  owner = 0;
  private owners: number[] = [];
  private next = 0;
  private used = 0;

  constructor(private readonly capacity: number, names: readonly Name[], passes: readonly Pass[]) {
    this.buffers = names.map((name) => [name, new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute]);
    this.meshes = passes.map(({ shape, order, ...look }) => {
      const geometry = new InstancedBufferGeometry();
      geometry.index = shape.index;
      Object.entries(shape.attributes).forEach(([name, attribute]) => geometry.setAttribute(name, attribute));
      this.buffers.forEach(([name, buffer]) => geometry.setAttribute(name, buffer));
      const mesh = new Mesh(geometry, new ShaderMaterial({ transparent: true, depthWrite: false, ...look }));
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = order;
      return mesh;
    });
  }

  /// Довге показуємо на власному місці: коло запасу не перепише його новим.
  add(values: Record<Name, Four>, index = this.next): number {
    this.next = (index + 1) % this.capacity;
    this.used = Math.min(this.capacity, Math.max(this.used, index + 1));
    this.owners[index] = this.owner;
    this.buffers.forEach(([name, buffer]) => {
      const [x, y, z, w]: Four = values[name];
      buffer.setXYZW(index, x, y, z, w);
    });
    return index;
  }

  /// Пересунути вже показане: аура йде за героєм. Без w четверте число лишається яким було.
  move(index: number, name: Name, x: number, y: number, z: number, w?: number) {
    const buffer = this.buffers.find(([known]) => known === name)![1];
    buffer.setXYZW(index, x, y, z, w ?? buffer.getW(index));
    buffer.needsUpdate = true;
  }

  /// Нульовий запис нічого не малює в жодному з шейдерів.
  erase(owner: number) {
    this.owners.forEach((known, index) => {
      if (known !== owner) return;
      this.owners[index] = 0;
      this.buffers.forEach(([, buffer]) => { buffer.setXYZW(index, 0, 0, 0, 0).needsUpdate = true; });
    });
  }

  flush() {
    this.buffers.forEach(([, buffer]) => { buffer.needsUpdate = true; });
    this.meshes.forEach((mesh) => { mesh.geometry.instanceCount = this.used; mesh.visible = this.used > 0; });
  }

  clear() {
    this.next = this.used = 0;
    this.owners = [];
    this.meshes.forEach((mesh) => { mesh.visible = false; });
  }

  dispose() {
    this.meshes.forEach((mesh) => { mesh.geometry.dispose(); mesh.material.dispose(); });
  }
}
