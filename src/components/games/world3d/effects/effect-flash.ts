import { Color, DataTexture, FloatType, LinearFilter, MathUtils, RGFormat, type Vector3 } from "three";
import type { SharedUniforms } from "../world-material";
import type { EffectClock } from "./effect-clock";

/// Уночі відблиск на камені сильніший на стільки, скільки забирає крива кадру.
const NIGHT_BOOST = 0.5;
type Flash = { at: Vector3; color: Color; strength: number; meters: number; bornAt: number; lasts: number; reach: DataTexture; rise?: number };

const RISE_SECONDS = 0.045;

/// Спалах раз розгорається й рівно гасне: жодного мерехтіння.
/// Одне тимчасове світло на сцену: світить найсильніший спалах цієї миті, без окремої лампи й тіней.
export class EffectFlash {
  /// Карта «нічого не заступає» — для малих спалахів, яким стіни не важать.
  readonly openReach = new DataTexture(new Float32Array([99, 99]), 1, 1, RGFormat, FloatType);
  owner = 0;
  private flashes: (Flash & { owner: number })[] = [];

  constructor(private readonly shared: SharedUniforms, private readonly clock: EffectClock) {
    this.openReach.magFilter = this.openReach.minFilter = LinearFilter;
    this.openReach.needsUpdate = true;
    this.clear();
  }

  add(flash: Flash) {
    this.flashes.push({ ...flash, owner: this.owner });
  }

  erase(owner: number) {
    this.flashes = this.flashes.filter((flash) => flash.owner !== owner);
    this.update();
  }

  update() {
    const now = this.clock.now.value;
    let [best, power] = [null as Flash | null, 0.004];
    for (const flash of this.flashes) {
      const age = now - flash.bornAt;
      if (age < 0 || age > flash.lasts) continue;
      const share = age / flash.lasts;
      const glow = flash.strength * Math.min(1, age / (flash.rise ?? RISE_SECONDS)) * (1 - share) ** 1.7;
      if (glow > power) [best, power] = [flash, glow];
    }
    if (!best) {
      if (!this.flashes.some(({ bornAt, lasts }) => bornAt + lasts > now)) this.flashes.length = 0;
      this.shared.uFlashAt.value.w = 0;
      return;
    }
    this.shared.uFlashAt.value.set(best.at.x, best.at.y, best.at.z, best.meters);
    this.shared.uFlashColor.value.copy(best.color).multiplyScalar(power * (1 + NIGHT_BOOST * (1 - MathUtils.smoothstep(this.shared.uDaylight.value, 0, 0.9))));
    this.shared.uFlashReach.value = best.reach;
  }

  clear() {
    this.flashes.length = 0;
    this.shared.uFlashAt.value.w = 0;
    this.shared.uFlashReach.value = this.openReach;
  }

  dispose() {
    this.clear();
    this.shared.uFlashReach.value = null;
    this.openReach.dispose();
  }
}
