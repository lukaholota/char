import { DataTexture, FloatType, NearestFilter, RGBAFormat } from "three";

const SIDE = 64;
export const NO_CUT = 1e6;
/// Частину зрізає не рівна площина, а похила скеля довкола (rock-cut).
export const ROCK_CUT = 2e6;
/// Замість видимості 0: разом із річчю зникає і її тінь.
export const GONE = -1;

/// Стан кожної частини світу лежить у текстурі: стіна ховається чи підсвічується без нового меша.
export class PartStates {
  private readonly data = new Float32Array(SIDE * SIDE * 4);
  readonly texture = new DataTexture(this.data, SIDE, SIDE, RGBAFormat, FloatType);

  constructor() {
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    for (let part = 0; part < SIDE * SIDE; part += 1) this.data.set([1, NO_CUT, 0, 0], part * 4);
    this.texture.needsUpdate = true;
  }

  set(part: number, visible: number, cutY: number, highlight: number, isProp = 0) {
    const offset = part * 4;
    const { data } = this;
    if (data[offset] === visible && data[offset + 1] === cutY && data[offset + 2] === highlight && data[offset + 3] === isProp) return;
    data[offset] = visible;
    data[offset + 1] = cutY;
    data[offset + 2] = highlight;
    data[offset + 3] = isProp;
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}
