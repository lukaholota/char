import { describe, expect, it } from "vitest";
import { parseWorldCue } from "@/rules/world3d/cue";
import { WORLD_LIMITS } from "@/rules/world3d/nodes";

const volume = { shape: "cone", origin: [100, 1300, -200], sizeFeet: 60, yaw: 90, pitch: -12.5 };
const cue = { sceneId: 119, from: "creature:12", spell: "Cone of Cold", volume };

describe("постановка кидка у світі", () => {
  it("бере лише відомі поля", () => {
    expect(parseWorldCue({ ...cue, secret: 1, volume: { ...volume, color: "red" } })).toEqual(cue);
    expect(parseWorldCue({ sceneId: 1, from: null, spell: null, volume: null })).toEqual({ sceneId: 1, from: null, spell: null, volume: null });
    expect(parseWorldCue({ ...cue, ruleset: "RULES_2024" })).toEqual({ ...cue, ruleset: "RULES_2024" });
    expect(parseWorldCue({ ...cue, ruleset: "RULES_3000" })).toEqual(cue);
    expect(parseWorldCue({ ...cue, damageType: "PIERCING" })).toEqual({ ...cue, damageType: "PIERCING" });
    expect(parseWorldCue({ ...cue, damageType: "LAVA" })).toEqual(cue);
    expect(parseWorldCue({ ...cue, isShot: true })).toEqual({ ...cue, isShot: true });
    expect(parseWorldCue({ ...cue, isShot: "так" })).toEqual(cue);
    const chosen = { ...cue, ruleset: "RULES_2014", spell: "Chromatic Orb", choice: "COLD" };
    expect(parseWorldCue(chosen)).toEqual(chosen);
    expect(parseWorldCue({ ...chosen, choice: "RADIANT" })).not.toHaveProperty("choice");
    const area = { shape: "circle", sizeFeet: 20, origin: { x: 0.4, y: 0.5 }, angle: 0, label: null };
    expect(parseWorldCue({ sceneId: 1, from: null, spell: "Web", volume: null, area })).toEqual({ sceneId: 1, from: null, spell: "Web", volume: null, area });
    expect(parseWorldCue({ ...cue, area: { ...area, shape: "star" } })).toEqual(cue);
    const wall = { shape: "line", origin: [0, 0, 0], sizeFeet: 60, heightFeet: 20, widthFeet: 1 };
    expect(parseWorldCue({ ...cue, volume: wall })?.volume).toEqual(wall);
  });

  it.each([
    ["не запис", null], ["список", [cue]], ["сцена рядком", { ...cue, sceneId: "119" }], ["сцена 0", { ...cue, sceneId: 0 }],
    ["чужий ключ", { ...cue, from: "wall:1" }], ["ключ із нулем", { ...cue, from: "hero:07" }], ["без from", { ...cue, from: undefined }],
    ["порожнє закляття", { ...cue, spell: "" }], ["задовге закляття", { ...cue, spell: "x".repeat(81) }],
    ["без зони", { ...cue, volume: undefined }], ["невідома форма", { ...cue, volume: { ...volume, shape: "star" } }],
    ["дробова точка", { ...cue, volume: { ...volume, origin: [0.5, 0, 0] } }], ["дві осі", { ...cue, volume: { ...volume, origin: [0, 0] } }],
    ["поза світом", { ...cue, volume: { ...volume, origin: [WORLD_LIMITS.reachMm + 1, 0, 0] } }], ["зависоко", { ...cue, volume: { ...volume, origin: [0, WORLD_LIMITS.heightMm + 1, 0] } }],
    ["розмір 0", { ...cue, volume: { ...volume, sizeFeet: 0 } }], ["задовга ширина", { ...cue, volume: { ...volume, widthFeet: 1001 } }],
    ["кут рядком", { ...cue, volume: { ...volume, yaw: "90" } }], ["кут безмежний", { ...cue, volume: { ...volume, pitch: Infinity } }], ["зайвий оберт", { ...cue, volume: { ...volume, yaw: 361 } }],
  ])("відкидає: %s", (_name, value) => {
    expect(parseWorldCue(value)).toBeNull();
  });
});
