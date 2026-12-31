import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { launchFireworks } from "@/components/games/world3d/effects/stage-fireworks";
import type { FireworksStep } from "@/rules/world3d/spells/effect-steps";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";

const FOLDER = join(process.cwd(), "src/components/games/world3d/effects");
/// Три спалахи на секунду — межа WCAG 2.3.1.
const MOST_HERTZ = 3;
const readRates = (source: string) => [
  ...[...source.matchAll(/(?:sin|cos)\([^;]*?(?:\b|v)[aA]ge\s*\*\s*([\d.]+)/g)].map((match) => Number(match[1]) / (Math.PI * 2)),
  ...[...source.matchAll(/(?:floor|fract)\((?:min\()?v?[aA]ge(?:,[\d.]+\))?\s*\*\s*([\d.]+)/g)].map((match) => Number(match[1])),
];

describe("миготіння", () => {
  it.each(readdirSync(FOLDER).filter((name) => /^effect-.*\.ts$/.test(name)))("%s не блимає частіше за межу", (name) => {
    expect(readRates(readFileSync(join(FOLDER, name), "utf8")).filter((hertz) => hertz > MOST_HERTZ)).toEqual([]);
  });

  it("лічильник бачить усі записи миготіння", () => {
    expect(readRates("x=sin(age*43.);z=cos(age*31.);y=hash(floor(age*24.));w=fract(age*9.);")).toEqual([43 / (Math.PI * 2), 31 / (Math.PI * 2), 24, 9]);
  });

  it("феєрверк світить на сцену одним мʼяким світлом: не частіше за межу й без стрибків кольору", () => {
    const add = vi.fn();
    const stage = { findFloor: (at: Vector3) => at.clone(), ribbons: { draw: () => {} }, base: { quality: "high" }, flash: { add, openReach: null } };
    const colors = { core: new Color("#fff1c0"), body: new Color("#ff40c0"), edge: new Color("#40ff80") };
    const step = findSpellPresentation("RULES_2014", "pyrotechnics")!.steps.find((one): one is FireworksStep => one.kind === "fireworks")!;
    launchFireworks(stage as unknown as EffectStage, { startAt: 0, schedule: { impact: 0 }, center: new Vector3(), colors, roll: () => 0.5 } as unknown as EffectShow, step);
    const lights = add.mock.calls.map(([light]) => light);
    expect(new Set(lights.map(({ color }) => color.getHex())).size).toBe(1);
    expect(new Set(lights.map(({ at }) => at.toArray().join())).size).toBe(1);
    for (const [index, light] of lights.slice(1).entries()) expect(light.bornAt - lights[index].bornAt).toBeGreaterThanOrEqual(1 / MOST_HERTZ);
    for (const { rise, strength } of lights) {
      expect(rise).toBeGreaterThanOrEqual(0.2);
      expect(strength).toBeLessThanOrEqual(1.2);
    }
  });
});
