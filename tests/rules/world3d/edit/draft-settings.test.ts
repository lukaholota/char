import { describe, expect, it } from "vitest";
import { mergeSettings } from "@/rules/world3d/edit/draft-settings";
import { DEFAULT_WORLD_SETTINGS as BASE, type WorldLevel } from "@/rules/world3d/nodes";

const level = (id: string, fromMm: number, name = id): WorldLevel => ({ id, name, fromMm, toMm: fromMm + 3000 });

describe("злиття налаштувань світу", () => {
  it("різні поля різних майстрів лишаються обидва", () => {
    expect(mergeSettings(BASE, { ...BASE, weather: "rain" }, { ...BASE, hour: 3 })).toEqual({ settings: { ...BASE, weather: "rain", hour: 3 }, isConflict: false });
  });
  it("те саме поле з різними значеннями — питання, з однаковими — ні", () => {
    expect(mergeSettings(BASE, { ...BASE, hour: 5 }, { ...BASE, hour: 9 })).toMatchObject({ isConflict: true, settings: { hour: 5 } });
    expect(mergeSettings(BASE, { ...BASE, hour: 5 }, { ...BASE, hour: 5 }).isConflict).toBe(false);
  });
  it("прибране мною необовʼязкове поле не повертається", () => {
    const base = { ...BASE, sight: "heroes" as const };
    expect(mergeSettings(base, BASE, base)).toEqual({ settings: BASE, isConflict: false });
  });
  it("поверхи зливаються поштучно й стоять знизу вгору", () => {
    const base = { ...BASE, levels: [level("ground", 0), level("old", 9000)] };
    const mine = { ...BASE, levels: [level("ground", 0), level("cellar", -3000)] };
    const theirs = { ...base, levels: [...base.levels, level("attic", 6000)] };
    const merged = mergeSettings(base, mine, theirs);
    expect(merged.isConflict).toBe(false);
    expect(merged.settings.levels.map(({ id }) => id)).toEqual(["cellar", "ground", "attic"]);
  });
  it("перейменований обома поверх і прибраний ними та змінений мною", () => {
    const base = { ...BASE, levels: [level("ground", 0)] };
    const mine = { ...BASE, levels: [level("ground", 0, "Зала")] };
    expect(mergeSettings(base, mine, { ...BASE, levels: [level("ground", 0, "Кухня")] })).toMatchObject({ isConflict: true, settings: { levels: [{ name: "Зала" }] } });
    expect(mergeSettings(base, mine, BASE)).toMatchObject({ isConflict: true });
    expect(mergeSettings(base, base, BASE).settings.levels).toEqual([]);
  });
});
