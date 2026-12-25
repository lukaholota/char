import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, Matrix4, Mesh, Quaternion, Vector3, type Material } from "three";
import { COSTUME_KINDS } from "../hero/costume-material";

const [GUT, WOOD, STEEL, FEATHER] = (["gut", "spruce", "steel", "linen"] as const).map((kind) => COSTUME_KINDS.indexOf(kind));
const UP = new Vector3(0, 1, 0);
const ARROW = { length: 0.74, thick: 0.0038 };
/// Стріла лежить на кулаці, трохи вище хвата.
const REST = new Vector3(0.012, 0.035, 0.02);
/// Плечі лука починають гнутися звідси; на повному натягу кінці відходять назад на BEND.
const [LIMB, BEND] = [0.14, 0.11];

/// Лук у руках: тятива йде за пальцями, плечі гнуться, на тятиві лежить стріла. Усе — в просторі самого лука.
export class BowDraw {
  readonly group = new Group();
  private readonly string: Mesh;
  private readonly arrow: Mesh;
  private readonly rest: Float32Array;
  private readonly tips: readonly Vector3[];
  private isBent = false;

  constructor(private readonly bow: Mesh, material: Material) {
    const spots = bow.geometry.getAttribute("position");
    const kinds = bow.geometry.getAttribute("kind");
    this.rest = Float32Array.from(spots.array);
    const gut = Array.from({ length: spots.count }, (_, at) => at).filter((at) => kinds.getX(at) === GUT).map((at) => new Vector3().fromBufferAttribute(spots, at));
    this.tips = [gut.reduce((best, spot) => (spot.y > best.y ? spot : best)), gut.reduce((best, spot) => (spot.y < best.y ? spot : best))];
    this.string = new Mesh(buildString(), material);
    this.arrow = new Mesh(buildArrow(), material);
    this.group.add(this.string, this.arrow);
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    for (const part of [this.string, this.arrow]) Object.assign(part, { castShadow: true, frustumCulled: false });
  }

  /// fingers — де у просторі лука пальці, share — наскільки тятива вже за ними; null — лук спущений.
  pull(place: Matrix4, fingers: Vector3 | null, share: number) {
    this.group.visible = fingers !== null;
    if (!fingers) return this.straighten();
    this.group.matrix.copy(place);
    const [top, bottom] = this.tips;
    const nock = new Vector3(0, 0, top.z).lerp(fingers.clone().setZ(Math.min(fingers.z, top.z)), share);
    const bend = Math.min(1, Math.max(0, top.z - nock.z) / 0.55);
    this.bendLimbs(bend);
    this.stretchString([this.bendSpot(top, bend), nock, this.bendSpot(bottom, bend)]);
    this.arrow.position.copy(nock);
    this.arrow.quaternion.copy(new Quaternion().setFromUnitVectors(UP, REST.clone().sub(nock).normalize()));
  }

  dispose() {
    this.string.geometry.dispose();
    this.arrow.geometry.dispose();
  }

  private bendSpot(spot: Vector3, bend: number): Vector3 {
    const far = Math.max(0, Math.abs(spot.y) - LIMB) / (this.tips[0].y - LIMB);
    return new Vector3(spot.x, spot.y * (1 - 0.06 * bend * far), spot.z - BEND * bend * far * far);
  }

  private bendLimbs(bend: number) {
    const spots = this.bow.geometry.getAttribute("position");
    const kinds = this.bow.geometry.getAttribute("kind");
    const spot = new Vector3();
    const [top, bottom] = this.tips.map((tip) => this.bendSpot(tip, bend));
    for (let at = 0; at < spots.count; at += 1) {
      spot.fromArray(this.rest, at * 3);
      const goal = kinds.getX(at) === GUT ? (spot.y > 0 ? top : bottom) : this.bendSpot(spot, bend);
      spots.setXYZ(at, goal.x, goal.y, goal.z);
    }
    spots.needsUpdate = true;
    this.isBent = true;
  }

  private straighten() {
    if (!this.isBent) return;
    const spots = this.bow.geometry.getAttribute("position");
    (spots.array as Float32Array).set(this.rest);
    spots.needsUpdate = true;
    this.isBent = false;
  }

  private stretchString(points: readonly Vector3[]) {
    const spots = this.string.geometry.getAttribute("position");
    points.forEach((point, at) => CORNERS.forEach(([x, z], corner) => spots.setXYZ(at * 3 + corner, point.x + x * 0.0016, point.y, point.z + z * 0.0016)));
    spots.needsUpdate = true;
  }
}

const CORNERS = [[1, 0], [-0.5, 0.87], [-0.5, -0.87]] as const;

function buildString(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(27), 3));
  geometry.setAttribute("normal", new BufferAttribute(Float32Array.from([0, 1, 2].flatMap(() => CORNERS.flatMap(([x, z]) => [x, 0, z]))), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(18), 2));
  geometry.setIndex([0, 1].flatMap((row) => [0, 1, 2].flatMap((side) => { const [a, b] = [row * 3 + side, row * 3 + ((side + 1) % 3)]; return [a, b, a + 3, b, b + 3, a + 3]; })));
  return dress(geometry, () => GUT);
}

/// Стріла вздовж +Y, вушко в нулі.
function buildArrow(): BufferGeometry {
  const { length, thick } = ARROW;
  const shaft = new CylinderGeometry(thick, thick, length, 6, 1).translate(0, length / 2, 0);
  const tip = new CylinderGeometry(0, 0.009, 0.045, 4, 1).translate(0, length + 0.02, 0);
  const vanes = [0, 1, 2].map((side) => buildVane().rotateY((side * Math.PI * 2) / 3));
  const parts = [shaft, tip, ...vanes];
  const kinds = parts.flatMap((part, at) => Array.from({ length: part.getAttribute("position").count }, () => (at === 0 ? WOOD : at === 1 ? STEEL : FEATHER)));
  const joined = new BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) joined.setAttribute(name, new BufferAttribute(Float32Array.from(parts.flatMap((part) => [...part.getAttribute(name).array])), size));
  let from = 0;
  joined.setIndex(parts.flatMap((part) => { const own = [...part.index!.array].map((at) => at + from); from += part.getAttribute("position").count; return own; }));
  parts.forEach((part) => part.dispose());
  return dress(joined, (at) => kinds[at]);
}

/// Пелюстка оперення, видима з обох боків.
function buildVane(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from([0, 0.03, 0, 0, 0.13, 0, 0.014, 0.045, 0, 0.011, 0.11, 0]), 3));
  geometry.setAttribute("normal", new BufferAttribute(Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(8), 2));
  return geometry.setIndex([0, 2, 1, 1, 2, 3, 0, 1, 2, 1, 3, 2]);
}

function dress(geometry: BufferGeometry, findKind: (vertex: number) => number): BufferGeometry {
  const { count } = geometry.getAttribute("position");
  geometry.setAttribute("kind", new BufferAttribute(Uint8Array.from({ length: count }, (_, at) => findKind(at)), 1));
  return geometry.setAttribute("shade", new BufferAttribute(new Uint8Array(count * 2).map((_, at) => (at % 2 ? 128 : 255)), 2, true));
}
