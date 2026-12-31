import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { steerAround } from "@/components/games/cast-effects/paint-body";
import { paintShow, STEP_PAINTERS } from "@/components/games/cast-effects/step-painters";
import { buildCastShow, measure, type ShownToken } from "@/rules/cast-show";
import type { Beat } from "@/rules/world3d/combat/beats";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import type { AreaShape } from "@/rules/game-areas";

const RULESETS = ["RULES_2014", "RULES_2024"] as const;
const FLAT_SHAPES: Record<string, AreaShape> = { sphere: "circle", cylinder: "circle", cone: "cone", line: "line", cube: "square" };
const CASTER: ShownToken = { key: "hero-1", x: 0, y: 0, radius: 0.75 };
const TARGET: ShownToken = { key: "creature-1", x: 6, y: 2, radius: 0.75 };

/// Полотно, що не малює, а перевіряє: жодна координата не сміє бути NaN.
function createCheckedContext(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { globalAlpha: 1, getTransform: () => ({ a: 40, b: 0, c: 0, d: 40, e: 0, f: 0 }), createRadialGradient: () => ({ addColorStop: () => {} }), createLinearGradient: () => ({ addColorStop: () => {} }) };
  state.createImageData = state.getImageData = (width: number, height: number) => ({ data: new Uint8ClampedArray(4 * (typeof height === "number" ? width * height : 1)) });
  return new Proxy(state, {
    get: (own, key: string) => own[key] ?? ((...values: unknown[]) => {
      for (const value of values) if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${key}(${values.join(", ")})`);
    }),
    set: (own, key: string, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${key} = ${value}`);
      own[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function buildShow(ruleset: (typeof RULESETS)[number], spell: string) {
  const shape = findSpatialProfile(ruleset, spell)?.shape, flat = shape && FLAT_SHAPES[shape.shape];
  const area = shape && flat ? { shape: flat, sizeFeet: shape.sizeFeet, angle: 20, origin: { x: 2, y: 1 } } : undefined;
  const beat = { seq: 5, kind: "cast", dice: 2, damageType: "FIRE", isCritical: false, targets: [{ key: { creatureId: 1 }, outcome: "hit" }], cue: { spell, isSpell: true, area } } as unknown as Beat;
  return buildCastShow(beat, { ruleset, source: CASTER, findToken: () => TARGET, toMeters: (spot) => spot })!;
}

describe("малювання кроків постановки на пласкій мапі", () => {
  beforeAll(() => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: createCheckedContext }) });
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("кожен вид кроку, крім піктограм, має свій малюнок", () => {
    const kinds = new Set(RULESETS.flatMap((ruleset) => PRESENTED_SPELLS.flatMap((key) => findSpellPresentation(ruleset, key)?.steps.map(({ kind }) => kind) ?? [])));
    kinds.delete("figure");
    expect([...kinds].filter((kind) => !Object.hasOwn(STEP_PAINTERS, kind))).toEqual([]);
  });

  it.each(RULESETS)("усі закляття %s малюються від початку до кінця без хибних координат", (ruleset) => {
    const ctx = createCheckedContext(), broken: string[] = [];
    const spells = PRESENTED_SPELLS.filter((spell) => ruleset === "RULES_2014" || findSpellPresentation(ruleset, spell) !== findSpellPresentation("RULES_2014", spell));
    for (const spell of spells) {
      try {
        const paintings = paintShow(buildShow(ruleset, spell));
        if (!paintings.length) broken.push(`${spell}: порожньо`);
        for (const { paint, lasts } of paintings) for (const share of [0.05, 0.6]) paint(ctx, lasts * share);
      } catch (error) {
        broken.push(`${spell}: ${String(error)}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("незнайомий вид кроку нічого не малює й не ламає решту закляття", () => {
    const show = buildShow("RULES_2014", "fireball"), unknown = { ...show.presentation.steps[0], kind: "not-drawn-yet" } as never;
    const mixed = { ...show, presentation: { ...show.presentation, steps: [...show.presentation.steps, unknown] } };
    expect(paintShow(mixed)).toHaveLength(paintShow(show).length);
  });

  it("вартові обходять фігуру на своєму колі, а вільне коло лишають рівним", () => {
    const figures = [{ angle: 0, far: 3, clear: 1 }, { angle: Math.PI, far: 0, clear: 1 }];
    for (let angle = 0; angle < Math.PI * 2; angle += 0.05) {
      const reach = steerAround(3.2, angle, figures);
      expect(measure({ x: Math.cos(angle) * reach, y: Math.sin(angle) * reach }, { x: 3, y: 0 })).toBeGreaterThanOrEqual(0.999);
    }
    expect(steerAround(3.2, Math.PI, figures)).toBe(3.2);
  });
});
