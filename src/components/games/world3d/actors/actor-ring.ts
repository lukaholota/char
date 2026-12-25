import { BufferAttribute, Color, Mesh, MeshBasicMaterial, RingGeometry, type Object3D } from "three";
import type { PersonTone } from "./people";

const TONES: Record<PersonTone, string> = { own: "#f0c266", ally: "#7fc6a4", foe: "#e0604c", neutral: "#c9b79a" };

const ORDER = { floor: 3, water: 22 };

export type RingMark = { isSelected: boolean; isTurn: boolean; isTarget: boolean };

/// Кільце під ногами: тон — сторона, товщина — вибір, другий обід — чий зараз хід.
export class ActorRing {
  private readonly base: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly halo: Mesh<RingGeometry, MeshBasicMaterial>;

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

  dispose() {
    for (const ring of [this.base, this.halo]) {
      ring.geometry.dispose();
      ring.material.dispose();
      ring.removeFromParent();
    }
  }
}

function buildRing(inner: number, outer: number, color: Color) {
  const geometry = new RingGeometry(inner, outer, 56).rotateX(-Math.PI / 2);
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(geometry.getAttribute("position").count * 3).map((_, index) => (index % 3 === 1 ? 1 : 0)), 3));
  const ring = new Mesh(geometry, new MeshBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  ring.position.y = 0.035;
  ring.renderOrder = ORDER.floor;
  return ring;
}
