import { describe, expect, it } from "vitest";
import { DEFAULT_LIGHT_LOOK, LIGHT_PRESETS } from "@/rules/game-lighting";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import type { FlatScene } from "@/rules/world3d/flat-scene/scene";
import type { LightNode, PropNode } from "@/rules/world3d/nodes";
import { findBurning } from "@/rules/world3d/prop-lights";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { createIds } from "../edit/helpers";
import { buildChoice, buildDrawnWall, buildInn, buildLight, INN } from "./helpers";

type Light = FlatScene["lights"][number];
const buildPreset = (key: string, x: number, y: number, patch: Partial<Light> = {}): Light => {
  const { brightFeet, dimFeet, coneDegrees = 360 } = LIGHT_PRESETS.find((preset) => preset.key === key)!;
  return buildLight(x, y, { brightFeet, dimFeet, look: { ...DEFAULT_LIGHT_LOOK, coneDegrees }, ...patch });
};
const convert = (lights: Light[], patch: Partial<FlatScene> = {}, place: "building" | "outdoors" | "cave" = "building") => {
  const { nodes } = convertFlatScene(buildInn({ lights, ...patch }), buildChoice(place, { hasTorches: false }), createIds())!.world;
  return { nodes, lamps: nodes.filter((node): node is LightNode => node.kind === "light"), stands: nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "candelabra") };
};
const styles = (lights: Light[]) => convert(lights).lamps.map(({ style }) => style);
/// Внутрішня грань північної стіни.
const NORTH = 0.2 * INN.depth - INN.depth / 2 + buildChoice().thickness / 2;

describe("вид світла з 2D", () => {
  it("смолоскип біля стіни висить на ній обличчям у кімнату й тримає своє сяйво", () => {
    const { lamps: [torch] } = convert([buildPreset("torch", 0.6, 0.23)]);
    expect(torch).toMatchObject({ style: "torch", color: 0xffa35c, yaw: 180, reach: 12_192 });
    expect(torch.at[1]).toBe(1800);
    expect(torch.at[2] - NORTH).toBeGreaterThan(100);
    expect(torch.at[2] - NORTH).toBeLessThan(200);
    expect(Math.abs(torch.at[0] - 0.1 * INN.width)).toBeLessThan(300);
  });

  it("смолоскип далеко від стіни лишається сяйвом там, де намальований", () => {
    expect(convert([buildPreset("torch", 0.5, 0.5)]).lamps[0]).toMatchObject({ style: "bare", at: [0, 1700, 0] });
  });

  it("смолоскип не переходить крізь стіну в сусідню кімнату", () => {
    /// За крок по той бік стіни — вузький закапелок, де вішати ніде.
    const lining = buildDrawnWall([0.22, 0.27], [0.78, 0.27], [0.78, 0.77], [0.22, 0.77], [0.22, 0.27]);
    const { lamps: [lamp] } = convert([buildPreset("torch", 0.5, 0.24)], { walls: [...buildInn().walls, lining] });
    expect(lamp.style).toBe("bare");
  });

  it("свічка стоїть на канделябрі, і власних свічок рушій до неї не домальовує", () => {
    const { nodes, lamps: [candle], stands } = convert([buildPreset("candle", 0.5, 0.5)]);
    expect(stands.map(({ at }) => at)).toEqual([[0, 0, 0]]);
    expect(candle).toMatchObject({ style: "candle", at: [0, 1720, 0], reach: 3048 });
    expect(findBurning(nodes, EMPTY_RUNTIME)).toEqual({ props: new Set([stands[0].id]), carried: new Set([candle.id]) });
  });

  it.each(["hooded-lantern", "bullseye-lantern"])("%s стоїть на підлозі", (key) => {
    const { lamps, stands } = convert([buildPreset(key, 0.5, 0.5)]);
    expect(lamps[0]).toMatchObject({ style: "lantern", at: [0, 170, 0] });
    expect(stands).toEqual([]);
  });

  it("незнайоме світло лишається сяйвом: інші відстані, власний колір, конус, чари", () => {
    const look = { ...DEFAULT_LIGHT_LOOK };
    expect(styles([
      buildPreset("candle", 0.3, 0.5, { dimFeet: 10 }), buildPreset("candle", 0.4, 0.5, { look: { ...look, color: "#38bdf8" } }),
      buildPreset("hooded-lantern", 0.5, 0.5, { look: { ...look, coneDegrees: 90 } }), buildPreset("daylight", 0.6, 0.5), buildPreset("dancing-lights", 0.7, 0.5),
    ])).toEqual(["bare", "bare", "bare", "bare", "bare"]);
  });

  it("зайняте місце — біля стіни, у дверях чи там, де вже стоїть інше світло, — лишає сяйво", () => {
    expect(styles([buildPreset("candle", 0.5, 0.21), buildPreset("hooded-lantern", 0.475, 0.757)])).toEqual(["bare", "bare"]);
    expect(styles([buildPreset("candle", 0.5, 0.5), buildPreset("candle", 0.51, 0.5)])).toEqual(["candle", "bare"]);
  });

  it("два смолоскипи поруч беруть різні місця стіни", () => {
    const [one, two] = convert([buildPreset("torch", 0.6, 0.23), buildPreset("torch", 0.6, 0.23)]).lamps;
    expect([one.style, two.style]).toEqual(["torch", "torch"]);
    expect(Math.hypot(one.at[0] - two.at[0], one.at[2] - two.at[2])).toBeGreaterThanOrEqual(600);
  });

  it("вимкнене лишається вимкненим, а надворі правила ті самі", () => {
    const { lamps, stands } = convert([buildPreset("candle", 0.5, 0.5, { isOn: false })], {}, "outdoors");
    expect([lamps[0].isOff, lamps[0].style, stands.length]).toEqual([true, "candle", 1]);
  });

  it("осип печери не ховає канделябра", () => {
    const { nodes, stands } = convert([buildPreset("candle", 0.23, 0.5)], {}, "cave");
    const heaps = nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "rockHeap");
    expect(heaps.length).toBeGreaterThan(3);
    expect(heaps.every(({ at }) => Math.hypot(at[0] - stands[0].at[0], at[2] - stands[0].at[2]) > 1600)).toBe(true);
  });
});
