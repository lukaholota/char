import { Data3DTexture, LinearFilter, RedFormat, UnsignedByteType, Vector3 } from "three";
import { EXPLORED_LIMITS, listExploredCells, packExplored, type Explored } from "@/rules/world3d/sight/exploration";
import type { WorldSpace } from "@/rules/world3d/space";
import type { WorldSightView } from "@/rules/world3d/sight/sight";
import type { Vec3Mm } from "@/rules/world3d/units";

const CELL_METERS = 1;
const FLOOR_METERS = 1.5;
/// shortcut: до 128 клітинок уздовж сторони, у ширшому світі клітинка памʼяті грубішає; дрібнити кварталами, коли зʼявляться світи понад 130 м.
const { minSide: MIN_SIDE, maxSide: MAX_SIDE, maxLevels: MAX_LEVELS } = EXPLORED_LIMITS;
const ABOVE_SURFACE_MM = 100;
const WALL_REACH_METERS = 2.6;
const SCAN_MS = 3;
const SEEN = 255;

type Column = { x: number; z: number };

/// Що ці очі вже бачили колись: груба решітка, яка заповнюється потроху. Де її зберегти, знає SeenKeeper.
export class SeenMap {
  readonly texture: Data3DTexture;
  private readonly data: Uint8Array<ArrayBuffer>;
  private readonly side: Vector3;
  private readonly cell: Vector3;
  private queue: Column[] = [];
  private isChanged = false;

  constructor(private readonly min: Vector3, private readonly size: Vector3) {
    const count = (length: number, cell: number, limit: number) => Math.max(MIN_SIDE, Math.min(limit, Math.ceil(length / cell)));
    this.side = new Vector3(count(size.x, CELL_METERS, MAX_SIDE), count(size.y, FLOOR_METERS, MAX_LEVELS), count(size.z, CELL_METERS, MAX_SIDE));
    this.cell = size.clone().divide(this.side);
    this.data = new Uint8Array(this.side.x * this.side.y * this.side.z);
    this.texture = new Data3DTexture(this.data, this.side.x, this.side.y, this.side.z);
    this.texture.format = RedFormat;
    this.texture.type = UnsignedByteType;
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  get isScanning() {
    return this.queue.length > 0;
  }

  isFor(min: Vector3, size: Vector3) {
    return this.min.equals(min) && this.size.equals(size);
  }

  /// Ближче до очей — раніше: навколо героя памʼять зʼявляється одразу.
  startScan(eyes: readonly Vector3[]) {
    const columns = Array.from({ length: this.side.x * this.side.z }, (_, index) => ({ x: index % this.side.x, z: Math.floor(index / this.side.x) }));
    const findGap = ({ x, z }: Column) => Math.min(...eyes.map((eye) => Math.hypot(this.min.x + (x + 0.5) * this.cell.x - eye.x, this.min.z + (z + 0.5) * this.cell.z - eye.z)));
    this.queue = columns.map((column) => ({ column, gap: findGap(column) })).sort((left, right) => right.gap - left.gap).map(({ column }) => column);
  }

  /// true — обхід завершено, і він додав нового.
  scan(space: WorldSpace, sight: WorldSightView): boolean {
    const until = performance.now() + SCAN_MS;
    while (this.queue.length && performance.now() < until) this.look(this.queue.pop()!, space, sight);
    if (this.isScanning || !this.isChanged) return false;
    this.isChanged = false;
    return true;
  }

  pack = (): Explored => packExplored(this.findSize(), this.data);

  /// Побачене з іншого пристрою чи минулого разу лише додається; решітка іншого розміру — інший світ.
  merge(explored: Explored | null) {
    if (!explored || explored.size.some((side, axis) => side !== this.findSize()[axis])) return;
    for (const at of listExploredCells(explored)) this.data[at] = SEEN;
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }

  private look({ x, z }: Column, space: WorldSpace, sight: WorldSightView) {
    const [worldX, worldZ] = [(this.min.x + (x + 0.5) * this.cell.x) * 1000, (this.min.z + (z + 0.5) * this.cell.z) * 1000];
    for (const { y } of space.listSurfaces(worldX, worldZ)) {
      const point: Vec3Mm = [worldX, y + ABOVE_SURFACE_MM, worldZ];
      if (sight.findPointSight(point) !== "hidden") this.mark(x, z, y / 1000);
    }
  }

  private mark(x: number, z: number, y: number) {
    const findLevel = (height: number) => Math.max(0, Math.min(this.side.y - 1, Math.floor((height - this.min.y) / this.cell.y)));
    for (let level = findLevel(y - 0.1); level <= findLevel(y + WALL_REACH_METERS); level += 1) {
      const at = (z * this.side.y + level) * this.side.x + x;
      if (this.data[at]) continue;
      this.data[at] = SEEN;
      this.isChanged = this.texture.needsUpdate = true;
    }
  }

  private findSize = (): Explored["size"] => [this.side.x, this.side.y, this.side.z];
}
