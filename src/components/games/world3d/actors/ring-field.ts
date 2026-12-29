import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, Matrix4, Mesh, MeshBasicMaterial, Vector3, type Object3D } from "three";

export const SPOKES = 56;
/// Спиці йдуть двома колами: спершу внутрішній край, тоді зовнішній.
export const EDGE = SPOKES + 1;
const HOOP_SPOTS = EDGE * 2;
const RING_SPOTS = HOOP_SPOTS * 2;
const RING_CORNERS = SPOKES * 6 * 2;
const FIRST_ROOM = 8;
const HEIGHT = 0.035;
const ORDER = { floor: 3, water: 22 };
const SPOT = new Vector3();

export type Hoop = { inner: number; outer: number; scale: number; color: Color; opacity: number; isShown: boolean; heights: Float32Array };
export type FieldRing = { place: Object3D; hoops: readonly [Hoop, Hoop]; isStale: boolean };

/// Кільця всіх учасників одним викликом. Вода малюється пізніше за підлогу, тож кільця на її поверхні — другим.
export class RingField extends Group {
  private readonly material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  private readonly floor = new RingSheet(this.material, ORDER.floor);
  private readonly water = new RingSheet(this.material, ORDER.water);

  constructor() {
    super();
    this.matrixAutoUpdate = false;
    this.add(this.floor, this.water);
  }

  put(ring: FieldRing, isAfloat: boolean) {
    const [to, from] = isAfloat ? [this.water, this.floor] : [this.floor, this.water];
    from.drop(ring);
    to.take(ring);
  }

  drop(ring: FieldRing) {
    this.floor.drop(ring);
    this.water.drop(ring);
  }

  dispose() {
    this.floor.geometry.dispose();
    this.water.geometry.dispose();
    this.material.dispose();
    this.removeFromParent();
  }
}

type Row = { ring: FieldRing; place: Matrix4; isShown: boolean };

/// Місця кілець — уже у світі, тож кожне лежить і на схилі, і на сходинках; переписуємо лише ті, що змінилися.
class RingSheet extends Mesh<BufferGeometry, MeshBasicMaterial> {
  private readonly rows: Row[] = [];
  private room = 0;

  constructor(material: MeshBasicMaterial, order: number) {
    super(new BufferGeometry(), material);
    Object.assign(this, { renderOrder: order, frustumCulled: false, matrixAutoUpdate: false });
    this.makeRoom(FIRST_ROOM);
    this.fitRows();
  }

  take(ring: FieldRing) {
    if (this.rows.some((row) => row.ring === ring)) return;
    ring.isStale = true;
    this.rows.push({ ring, place: new Matrix4(), isShown: false });
    if (this.rows.length > this.room) this.makeRoom(this.room * 2);
    this.fitRows();
  }

  drop(ring: FieldRing) {
    const at = this.rows.findIndex((row) => row.ring === ring);
    if (at < 0) return;
    const last = this.rows.pop()!;
    if (last.ring !== ring) {
      this.rows[at] = last;
      last.ring.isStale = true;
    }
    this.fitRows();
  }

  override updateMatrixWorld(force?: boolean) {
    this.rows.forEach((row, at) => {
      const { place } = row.ring;
      place.updateMatrixWorld();
      if (!row.ring.isStale && row.isShown === place.visible && row.place.equals(place.matrixWorld)) return;
      row.place.copy(place.matrixWorld);
      row.isShown = place.visible;
      row.ring.isStale = false;
      this.write(row, at);
    });
    super.updateMatrixWorld(force);
  }

  private write({ ring, place, isShown }: Row, at: number) {
    const spots = this.geometry.getAttribute("position") as BufferAttribute, colors = this.geometry.getAttribute("color") as BufferAttribute;
    ring.hoops.forEach((hoop, which) => {
      const first = at * RING_SPOTS + which * HOOP_SPOTS;
      const { color: { r, g, b }, opacity, heights } = hoop;
      for (let spoke = 0; spoke < HOOP_SPOTS; spoke += 1) {
        // Схований обід стягуємо в точку: на екрані від нього нічого не лишається.
        if (isShown && hoop.isShown) {
          const { x, z } = findRim(hoop, spoke);
          SPOT.set(x, HEIGHT + heights[spoke], z).applyMatrix4(place);
        } else SPOT.set(0, 0, 0);
        spots.setXYZ(first + spoke, SPOT.x, SPOT.y, SPOT.z);
        colors.setXYZW(first + spoke, r, g, b, opacity);
      }
    });
    for (const values of [spots, colors]) {
      values.addUpdateRange(at * RING_SPOTS * values.itemSize, RING_SPOTS * values.itemSize);
      values.needsUpdate = true;
    }
  }

  private fitRows() {
    this.geometry.setDrawRange(0, this.rows.length * RING_CORNERS);
    this.visible = this.rows.length > 0;
  }

  private makeRoom(room: number) {
    this.room = room;
    this.geometry.dispose();
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array(room * RING_SPOTS * 3), 3).setUsage(DynamicDrawUsage));
    this.geometry.setAttribute("color", new BufferAttribute(new Float32Array(room * RING_SPOTS * 4), 4).setUsage(DynamicDrawUsage));
    this.geometry.setIndex(Array.from({ length: room * 2 }, (_, hoop) => listCorners(hoop * HOOP_SPOTS)).flat());
    this.rows.forEach(({ ring }) => { ring.isStale = true; });
  }
}

export function findRim({ inner, outer, scale }: Hoop, spoke: number) {
  const reach = (spoke < EDGE ? inner : outer) * scale, turn = ((spoke % EDGE) / SPOKES) * Math.PI * 2;
  return { x: Math.cos(turn) * reach, z: -Math.sin(turn) * reach };
}

const listCorners = (first: number) => Array.from({ length: SPOKES }, (_, at) => first + at).flatMap((near) => [near, near + EDGE, near + 1, near + EDGE, near + EDGE + 1, near + 1]);
