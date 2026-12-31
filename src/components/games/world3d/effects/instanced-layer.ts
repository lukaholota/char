import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, type BufferGeometry, type ShaderMaterialParameters } from "three";

import { NOTHING_KEPT, paceLife, type Kept, type Life, type Pace } from "./held-life";

type Pass = ShaderMaterialParameters & { shape: BufferGeometry; order: number };
export type Four = readonly [number, number, number, number];

/// Запас однакових частинок по колу: показ займає вільні місця, рух рахує відеокарта за часом народження.
export class InstancedLayer<Name extends string> {
  readonly meshes: Mesh<InstancedBufferGeometry, ShaderMaterial>[];
  private readonly buffers: [Name, InstancedBufferAttribute][];
  /// Чий показ зараз ставлять; 0 — нічий.
  owner = 0;
  kept: Kept = NOTHING_KEPT;
  private owners: number[] = [];
  private room: number;
  private next = 0;
  private used = 0;

  constructor(private readonly capacity: number, names: readonly Name[], passes: readonly Pass[]) {
    this.buffers = names.map((name) => [name, new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute]);
    this.room = capacity;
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
  add(values: Record<Name, Four>, index = this.findNext()): number {
    this.next = (index + 1) % this.room;
    this.used = Math.min(this.room, Math.max(this.used, index + 1));
    this.owners[index] = this.owner;
    this.buffers.forEach(([name, buffer]) => {
      const [x, y, z, w]: Four = values[name];
      buffer.setXYZW(index, x, y, z, w);
    });
    return index;
  }

  /// Пересунути вже показане: аура йде за героєм. Без w четверте число лишається яким було.
  move(index: number, name: Name, x: number, y: number, z: number, w?: number) {
    const buffer = this.findBuffer(name);
    buffer.setXYZW(index, x, y, z, w ?? buffer.getW(index));
    buffer.needsUpdate = true;
  }

  /// Поміняти одне число вже показаного.
  adjust(index: number, name: Name, component: number, value: number) {
    const buffer = this.findBuffer(name);
    buffer.setComponent(index, component, value);
    buffer.needsUpdate = true;
  }

  /// Те, що тримає зона, місць у показів не забирає: запас росте на стільки ж.
  makeRoom() {
    const step = Math.ceil(this.capacity / 2);
    const room = this.capacity + Math.ceil(this.owners.filter((owner) => this.kept.has(owner)).length / step) * step;
    if (room <= this.room) return;
    this.room = room;
    /// Без цього three і далі малює не більше, ніж уміщалося спершу.
    this.meshes.forEach(({ geometry }) => geometry.dispose());
    this.buffers.forEach((entry) => {
      const [name, { array }] = entry;
      const grown = new Float32Array(room * 4);
      grown.set(array);
      entry[1] = new InstancedBufferAttribute(grown, 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      this.meshes.forEach(({ geometry }) => geometry.setAttribute(name, entry[1]));
    });
  }

  /// Покази скінчилися, а зони стоять: коло починається спочатку, минаючи їхні місця.
  rest() {
    const isHeld = (owner: number) => this.kept.has(owner);
    new Set(this.owners).forEach((owner) => { if (owner && !isHeld(owner)) this.erase(owner); });
    this.next = 0;
    this.used = this.owners.findLastIndex(isHeld) + 1;
    this.flush();
  }

  pace(owner: number, { born, lasts, waits, tail }: Life<Name>, pace: Pace) {
    const [bornIn, lastsIn, waitsIn] = [this.findBuffer(born[0]), this.findBuffer(lasts[0]), waits && this.findBuffer(waits[0])];
    this.owners.forEach((known, index) => {
      if (known !== owner) return;
      const before = lastsIn.getComponent(index, lasts[1]);
      const after = paceLife(bornIn.getComponent(index, born[1]) + (waitsIn?.getComponent(index, waits![1]) ?? 0), before, pace, tail);
      if (after === before) return;
      lastsIn.setComponent(index, lasts[1], after);
      lastsIn.needsUpdate = true;
    });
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

  private findBuffer(name: Name): InstancedBufferAttribute {
    return this.buffers.find(([known]) => known === name)![1];
  }

  private findNext(): number {
    for (let index = this.next, tried = 0; tried < this.room; index = (index + 1) % this.room, tried += 1) if (!this.kept.has(this.owners[index])) return index;
    return this.next;
  }
}
