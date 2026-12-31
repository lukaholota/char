import { describe, expect, it } from "vitest";
import { buildSpellKey, getAllSpells } from "@/lib/spellsData";
import type { EffectPresentation } from "@/rules/world3d/spells/effect-steps";
import { findCrossingMs, findFrontMs, findStart, scheduleEffect, SHAFT_FALLS_MS } from "@/rules/world3d/spells/effect-timing";
import { findPresentation } from "@/rules/world3d/spells/find-presentation";
import { fly, flyBack, present } from "@/rules/world3d/spells/presentation-parts";
import { listSpellChoices } from "@/rules/world3d/spells/spell-choices";

const DAMAGE = [null, "FIRE", "COLD", "RADIANT", "NECROTIC", "FORCE", "THUNDER", "LIGHTNING", "ACID", "POISON", "PSYCHIC", "SLASHING", "PIERCING", "BLUDGEONING"] as const;
const SHAPES = [{ hasVolume: true, hasFlight: false }, { hasVolume: false, hasFlight: true }, { hasVolume: false, hasFlight: false }];

function* listShown(ruleset: "RULES_2014" | "RULES_2024") {
  for (const spell of [null, ...new Set(getAllSpells(ruleset).map(buildSpellKey))]) for (const choice of [null, ...(spell ? listSpellChoices(ruleset, spell).map(({ key }) => key) : [])])
    for (const damageType of DAMAGE) for (const shape of SHAPES) yield { name: [spell, choice, damageType, shape.hasVolume ? "зона" : shape.hasFlight ? "постріл" : "дотик"].join(" "), shown: findPresentation({ ruleset, spell, choice, damageType, isHealing: false, ...shape }) };
}

/// Замах героя перед закляттям і межа, що лишає запас на старт показу до повної секунди.
const [SWING_MS, SOON_MS] = [380, 920];

/// Коли крок торкається цілі відносно удару: те, що падає згори, ще має долетіти.
const listTouches = ({ steps, windupMs }: EffectPresentation) => steps.flatMap((step) => {
  if (step.kind === "gather" || step.kind === "flight") return [];
  const falls = step.kind === "cloud" && step.look === "pillar" ? step.opensMs : step.kind === "slash" && step.form === "shaft" ? SHAFT_FALLS_MS : 0;
  return [{ at: findStart(step.from, windupMs, windupMs) + step.at - windupMs + falls, isFalling: falls > 0 }];
});

describe.each(["RULES_2014", "RULES_2024"] as const)("число не раніше за удар, %s", (ruleset) => {
  it("у кожного закляття, вибору, виду шкоди й удару зброєю", () => {
    const early = [...listShown(ruleset)].filter(({ shown }) => {
      const touches = listTouches(shown);
      const number = findFrontMs(shown.steps, 0);
      return Math.min(...touches.map(({ at }) => at)) > number || touches.some(({ at, isFalling }) => isFalling && at > number);
    });
    expect(early.map(({ name }) => name)).toEqual([]);
  });

  it("наслідок видно швидше за секунду після кубиків навіть через усе поле", () => {
    const late = [...listShown(ruleset)].filter(({ shown }) => {
      const wait = Math.max(0, SWING_MS - shown.windupMs);
      return wait + scheduleEffect(shown, [90]).impact + findFrontMs(shown.steps, 0) > SOON_MS;
    });
    expect(late.map(({ name }) => name)).toEqual([]);
  });
});

describe("flight back to the palm", () => {
  const colors = { core: "#fff", body: "#fff", edge: "#fff", dark: "#000" };
  const out = fly("arc", "dart", 0.08, 300, 10);
  const back = flyBack("arc", "dart", 0.08, 300, 10, 3, { at: 200, gapMs: 100 });

  it("does not delay the touch, with or without a flight out", () => {
    expect(scheduleEffect(present("boon", colors, [back], []), [5]).impact).toBe(present("boon", colors, [back], []).windupMs);
    expect(scheduleEffect(present("boon", colors, [out, back], []), [4]).impact).toBe(scheduleEffect(present("boon", colors, [out], []), [4]).impact);
  });

  it("keeps the show open until the last crossing burns out", () => {
    const { impact, end } = scheduleEffect(present("boon", colors, [out, back], []), [2, 5]);
    expect(findCrossingMs(back, 5)).toBe(500);
    expect(end - scheduleEffect(present("boon", colors, [out], []), [2, 5]).impacts[1]).toBe(200 + 3 * (500 + 100) + 300);
    expect(end).toBeGreaterThan(impact);
  });
});
