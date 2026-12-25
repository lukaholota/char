import { DataTexture, FloatType, NearestFilter, RGBAFormat } from "three";

const SIDE = 64;
export const NO_CUT = 1e6;

/// Стан кожної частини світу лежить у текстурі: стіна ховається чи підсвічується без нового меша.
export class PartStates {
  private readonly data = new Float32Array(SIDE * SIDE * 4);
  readonly texture = new DataTexture(this.data, SIDE, SIDE, RGBAFormat, FloatType);

  constructor() {
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    for (let part = 0; part < SIDE * SIDE; part += 1) this.data.set([1, NO_CUT, 0, 1], part * 4);
    this.texture.needsUpdate = true;
  }

  set(part: number, visible: number, cutY: number, highlight: number, glow = 1) {
    const offset = part * 4;
    const { data } = this;
    if (data[offset] === visible && data[offset + 1] === cutY && data[offset + 2] === highlight && data[offset + 3] === glow) return;
    data[offset] = visible;
    data[offset + 1] = cutY;
    data[offset + 2] = highlight;
    data[offset + 3] = glow;
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}
