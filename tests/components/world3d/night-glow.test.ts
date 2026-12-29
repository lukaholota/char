import { readFileSync } from "node:fs";
import { MathUtils, Vector3, Color } from "three";
import { describe, expect, it } from "vitest";
import { EffectClock } from "@/components/games/world3d/effects/effect-clock";
import { EffectFlash } from "@/components/games/world3d/effects/effect-flash";
import { GLOW_PARS } from "@/components/games/world3d/effects/scene-depth";
import { createFieldUniforms } from "@/components/games/world3d/spell-field";
import type { SharedUniforms } from "@/components/games/world3d/world-material";

const NIGHT_EXPOSURE = 1.8;
const HELPERS = { max: Math.max, min: Math.min, sqrt: Math.sqrt, clamp: MathUtils.clamp, mix: MathUtils.lerp, vec3: (value: number) => value, smoothstep: (low: number, high: number, at: number) => MathUtils.smoothstep(at, low, high) };

/// Формули беремо з самих шейдерів: зміниться крива кадру — розійдеться й підйом.
function readFormula(source: string, names: string[]) {
  const run = new Function(...Object.keys(HELPERS), ...names, source.replace(/\b(float|vec3) /g, "let "));
  return (...values: unknown[]): number => run(...Object.values(HELPERS), ...values);
}

const findGlowGain = readFormula(/findGlowGain\(float peak\)\{(.+)\}/.exec(GLOW_PARS)![1], ["peak"]);
const limit = Number(/min\(light,vec3\(([\d.]+)\)\)/.exec(GLOW_PARS)![1]);
const liftChannel = readFormula(/liftGlow\(vec3 light\)\{(.+)\}/.exec(GLOW_PARS)![1].replace("max(held.r,max(held.g,held.b))", "brightest").replace("min(held.r,min(held.g,held.b))", "dimmest"), ["light", "brightest", "dimmest", "uDaylight", "findGlowGain"]);
const liftGlow = (light: number[], uDaylight: number) => light.map((channel) => liftChannel(channel, Math.min(Math.max(...light), limit), Math.min(...light, limit), uDaylight, findGlowGain));

const readHeld = readFormula(`${/float peak=max\(color\.r.+?over\)\);/.exec(readFileSync("src/components/games/world3d/post.ts", "utf8"))![0]} return held/peak;`, ["color"]);
function see(light: number[]) {
  const [r, g, b] = light.map((channel) => channel * NIGHT_EXPOSURE);
  const held = readHeld({ r, g, b });
  return [r * held, g * held, b * held];
}
const FLAME = [1, 0.42, 0.1];

describe("нічне сяйво чарів", () => {
  it("уночі доходить до ока таким яскравим, яким його задумано", () => {
    for (const seen of [0.2, 0.6, 1, 1.5, 2]) {
      const light = FLAME.map((channel) => (channel * seen) / NIGHT_EXPOSURE);
      const [red, green, blue] = see(liftGlow(light, 0));
      expect(red).toBeCloseTo(seen, 2);
      expect(green / (FLAME[1] * seen)).toBeGreaterThan(0.9);
      expect(green / (FLAME[1] * seen)).toBeLessThan(1.01);
      expect(blue).toBeLessThan(FLAME[2] * seen * 1.01);
      /// Найслабшу барву шейдер не чіпає; на екрані її трохи пригасить крива кадру разом із яскравішим червоним.
      expect(liftGlow(light, 0)[2]).toBeCloseTo(light[2], 6);
    }
  });

  it("найяскравіша середина вогню жовтіє, а не лишається помаранчевою", () => {
    const findYellow = ([red, green]: number[]) => green / red;
    const hot = FLAME.map((channel) => channel * 2.4);
    expect(findYellow(liftGlow(hot, 0))).toBeGreaterThan(findYellow(hot) * 1.3);
    expect(Math.max(...liftGlow(hot, 0))).toBeLessThan(4 / NIGHT_EXPOSURE + 0.5);
  });

  it("синього в золоте не домішує: вогонь лишається золотим, а не кремовим", () => {
    const hot = FLAME.map((channel) => channel * 1.1);
    const [red, , blue] = liftGlow(hot, 0);
    expect(blue / hot[2]).toBeLessThan(1 + (red / hot[0] - 1) * 0.05);
  });

  it("удень нічого не міняє, а в сутінках наростає без стрибка", () => {
    expect(liftGlow(FLAME, 0.95)).toEqual(FLAME);
    const lifts = Array.from({ length: 21 }, (_, step) => liftGlow(FLAME, 0.9 - step * 0.045)[0]);
    lifts.slice(1).forEach((lift, index) => { expect(lift).toBeGreaterThanOrEqual(lifts[index]); expect(lift - lifts[index]).toBeLessThan(0.15); });
  });

  it("відблиск спалаху на камені сильніший лише вночі", () => {
    const shine = (daylight: number) => {
      const shared = { ...createFieldUniforms(), uDaylight: { value: daylight } } as unknown as SharedUniforms;
      const clock = new EffectClock();
      const flash = new EffectFlash(shared, clock);
      flash.add({ at: new Vector3(), color: new Color(1, 1, 1), strength: 1, meters: 5, bornAt: clock.now.value - 0.1, lasts: 1, reach: flash.openReach });
      flash.update();
      return shared.uFlashColor.value.r;
    };
    expect(shine(0.95)).toBeCloseTo((1 - 0.1) ** 1.7, 5);
    expect(shine(0)).toBeGreaterThan(shine(0.95) * 1.2);
  });
});
