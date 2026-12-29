import { Color, type Object3D, type Vector3 } from "three";
import type { PersonTone } from "./people";
import { EDGE, findRim, SPOKES, type FieldRing, type Hoop, type RingField } from "./ring-field";

const TONES: Record<PersonTone, string> = { own: "#f0c266", ally: "#7fc6a4", foe: "#e0604c", neutral: "#c9b79a" };
const HALO = { turn: "#fff0c4", target: "#ff8a66" };

export type RingMark = { isSelected: boolean; isTurn: boolean; isTarget: boolean };

/// Кільце під ногами: тон — сторона, товщина — вибір, другий обід — чий зараз хід. Малює його спільне поле кілець.
export class ActorRing implements FieldRing {
  readonly hoops: readonly [Hoop, Hoop];
  isStale = true;
  /// Де й яким кільце востаннє лягло на землю; порожньо — воно рівне.
  private laid = "";
  private isAfloat = false;

  constructor(readonly place: Object3D, radius: number, tone: PersonTone, private readonly field: RingField) {
    this.hoops = [buildHoop(radius * 1.02, radius * 1.13, TONES[tone]), buildHoop(radius * 1.22, radius * 1.32, HALO.turn)];
    field.put(this, this.isAfloat);
  }

  mark({ isSelected, isTurn, isTarget }: RingMark) {
    const [base, halo] = this.hoops;
    base.opacity = isSelected || isTarget ? 0.95 : 0.42;
    base.scale = isSelected ? 1.06 : 1;
    halo.isShown = isTurn || isTarget;
    halo.color.set(isTarget ? HALO.target : HALO.turn);
    this.isStale = true;
  }

  /// Вода малюється пізніше за підлогу: кільце на її поверхні має лягти поверх неї.
  float(isAfloat: boolean) {
    if (isAfloat === this.isAfloat) return;
    this.isAfloat = isAfloat;
    this.field.put(this, isAfloat);
  }

  /// at — місце кільця, null — воно рівне; findHeight — наскільки вища за нього земля в точці (x, z), null — там порожнеча, і край висить рівно між сусідніми.
  drape(at: Vector3 | null, findHeight: (x: number, z: number) => number | null) {
    const [base, halo] = this.hoops;
    const laid = at ? [...at.toArray(), base.scale, halo.isShown].join() : "";
    if (laid === this.laid) return;
    this.laid = laid;
    this.isStale = true;
    for (const hoop of this.hoops) {
      if (!at) hoop.heights.fill(0);
      else if (hoop.isShown) layOnGround(hoop, findHeight);
    }
  }

  dispose() {
    this.field.drop(this);
  }
}

const buildHoop = (inner: number, outer: number, tone: string): Hoop => ({ inner, outer, scale: 1, color: new Color(tone), opacity: 0.42, isShown: true, heights: new Float32Array(EDGE * 2) });

/// Висота в кожної точки своя: сходинка ріже обід навскоси.
function layOnGround(hoop: Hoop, findHeight: (x: number, z: number) => number | null) {
  for (const first of [0, EDGE]) {
    const heights = Array.from({ length: SPOKES }, (_, at) => {
      const { x, z } = findRim(hoop, first + at);
      return findHeight(x, z);
    });
    for (let at = 0; at < EDGE; at += 1) hoop.heights[first + at] = heights[at % SPOKES] ?? bridgeGap(heights, at);
  }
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
