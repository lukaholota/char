import { BufferAttribute, Color, Mesh, MeshBasicMaterial, RingGeometry, type Object3D, type Vector3 } from "three";
import type { PersonTone } from "./people";

const TONES: Record<PersonTone, string> = { own: "#f0c266", ally: "#7fc6a4", foe: "#e0604c", neutral: "#c9b79a" };

const ORDER = { floor: 3, water: 22 };
const SPOKES = 56;

export type RingMark = { isSelected: boolean; isTurn: boolean; isTarget: boolean };

/// Кільце під ногами: тон — сторона, товщина — вибір, другий обід — чий зараз хід.
export class ActorRing {
  private readonly base: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly halo: Mesh<RingGeometry, MeshBasicMaterial>;
  /// Де й яким кільце востаннє лягло на землю; порожньо — воно рівне.
  private laid = "";

  constructor(parent: Object3D, radius: number, tone: PersonTone) {
    const color = new Color(TONES[tone]);
    this.base = buildRing(radius * 1.02, radius * 1.13, color);
    this.halo = buildRing(radius * 1.22, radius * 1.32, new Color("#fff0c4"));
    parent.add(this.base, this.halo);
  }

  mark({ isSelected, isTurn, isTarget }: RingMark) {
    this.base.material.opacity = isSelected || isTarget ? 0.95 : 0.42;
    this.base.scale.setScalar(isSelected ? 1.06 : 1);
    this.halo.visible = isTurn || isTarget;
    this.halo.material.color.set(isTarget ? "#ff8a66" : "#fff0c4");
  }

  /// Вода малюється пізніше за підлогу: кільце на її поверхні має лягти поверх неї.
  float(isAfloat: boolean) {
    this.base.renderOrder = this.halo.renderOrder = isAfloat ? ORDER.water : ORDER.floor;
  }

  /// at — місце кільця, null — воно рівне; findHeight — наскільки вища за нього земля в точці (x, z), null — там порожнеча, і край висить рівно між сусідніми.
  drape(at: Vector3 | null, findHeight: (x: number, z: number) => number | null) {
    const laid = at ? [...at.toArray(), this.base.scale.x, this.halo.visible].join() : "";
    if (laid === this.laid) return;
    this.laid = laid;
    for (const ring of [this.base, this.halo]) if (!at || ring.visible) layOnGround(ring, at ? findHeight : () => 0);
  }

  dispose() {
    for (const ring of [this.base, this.halo]) {
      ring.geometry.dispose();
      ring.material.dispose();
      ring.removeFromParent();
    }
  }
}

/// Спиці йдуть двома колами: спершу внутрішній край, тоді зовнішній. Висота в кожної точки своя: сходинка ріже обід навскоси.
function layOnGround({ geometry, scale }: Mesh<RingGeometry>, findHeight: (x: number, z: number) => number | null) {
  const spots = geometry.getAttribute("position"), outer = SPOKES + 1;
  for (const first of [0, outer]) {
    const heights = Array.from({ length: SPOKES }, (_, at) => findHeight(spots.getX(first + at) * scale.x, spots.getZ(first + at) * scale.z));
    for (let at = 0; at < outer; at += 1) spots.setY(first + at, (heights[at % SPOKES] ?? bridgeGap(heights, at)) / scale.y);
  }
  spots.needsUpdate = true;
}

function bridgeGap(heights: readonly (number | null)[], at: number): number {
  const findNearest = (way: number) => {
    for (let far = 1; far < SPOKES; far += 1) {
      const height = heights[(at + way * far + SPOKES * 2) % SPOKES];
      if (height !== null) return { far, height };
    }
    return { far: 1, height: 0 };
  };
  const [before, after] = [findNearest(-1), findNearest(1)];
  return (before.height * after.far + after.height * before.far) / (before.far + after.far);
}

function buildRing(inner: number, outer: number, color: Color) {
  const geometry = new RingGeometry(inner, outer, SPOKES).rotateX(-Math.PI / 2);
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3).map((_, index) => (index % 3 === 1 ? 1 : 0)), 3));
  const ring = new Mesh(geometry, new MeshBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  ring.position.y = 0.035;
  ring.renderOrder = ORDER.floor;
  return ring;
}
