import { describe, expect, it } from "vitest";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldUnderlay } from "@/rules/world3d/nodes";
import { parseWorldSettings } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";

const UNDERLAY: WorldUnderlay = { size: [30_480, 15_240], center: [0, 0], y: 0, shownTo: "all" };
const seeAsPlayer = (underlay: WorldUnderlay) => projectWorldForPlayer({ settings: { ...DEFAULT_WORLD_SETTINGS, underlay }, nodes: [] }, EMPTY_RUNTIME).document.settings;

describe("картинка мапи під світом", () => {
  it("переживає збереження, а світ без неї лишається як був", () => {
    expect(parseWorldSettings({ ...DEFAULT_WORLD_SETTINGS, underlay: UNDERLAY })?.underlay).toEqual(UNDERLAY);
    expect(parseWorldSettings(DEFAULT_WORLD_SETTINGS)).not.toHaveProperty("underlay");
  });
  it.each([{ size: [0, 100] }, { size: [30_480] }, { center: [1e9, 0] }, { y: 1e9 }, { y: 0.5 }, { shownTo: "players" }, { url: "https://example.test/x.webp" }])("відкидає %j", (patch) => {
    expect(parseWorldSettings({ ...DEFAULT_WORLD_SETTINGS, underlay: { ...UNDERLAY, ...patch } })).toBeNull();
  });
  it("гравець дізнається про неї, лише коли її показують усім", () => {
    expect(seeAsPlayer(UNDERLAY).underlay).toEqual(UNDERLAY);
    for (const shownTo of ["gm", "none"] as const) expect(seeAsPlayer({ ...UNDERLAY, shownTo })).not.toHaveProperty("underlay");
  });
});
