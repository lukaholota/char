import { describe, expect, it } from "vitest";
import { EMPTY_RUNTIME, type LightNode, type PropNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildPropLight, findBurning, findOwnLights, listPropFlames } from "@/rules/world3d/prop-lights";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

const prop = (model: string, extra: Partial<PropNode> = {}): PropNode => ({ id: model, kind: "prop", model, at: [1000, 60, 2000], yaw: 0, scale: 1, ...extra });

describe("світло предметів", () => {
  it.each(["candlestick", "candelabra", "chandelier", "altar", "oilLamp", "brazier", "campfire", "hearth", "streetLamp"] as const)("%s приносить справжнє світло там, де горить", (model) => {
    const light = buildPropLight(prop(model, { group: "Хата", level: "first" }), "light-1")!;
    expect(parseWorldNode(light)).not.toBeNull();
    expect(light).toMatchObject({ group: "Хата", level: "first" });
    expect(light.at[1]).toBeGreaterThan(60);
    expect(findOwnLights(prop(model), [light])).toEqual([light]);
    const [width, height, depth] = WORLD_PROPS[model].size;
    const [CANDLE_ON_TOP, WICK] = [200, 10];
    for (const { at: [x, y, z] } of listPropFlames(model)) expect([Math.abs(x) <= width / 2 + WICK, y > 0 && y <= height + CANDLE_ON_TOP, Math.abs(z) <= depth / 2 + WICK]).toEqual([true, true, true]);
  });

  it("звичайні предмети світла не мають", () => {
    expect(buildPropLight(prop("table"), "light-1")).toBeNull();
    expect(listPropFlames("table")).toEqual([]);
    expect(findOwnLights(prop("table"), [])).toEqual([]);
  });

  it.each(["crystalCluster", "mushrooms"] as const)("%s світить лише в печері, без полумʼя, і впізнає світло поруч як своє", (model) => {
    expect(buildPropLight(prop(model), "light")).toBeNull();
    const light = buildPropLight(prop(model), "light", true)!;
    expect(parseWorldNode(light)).toEqual(light);
    expect(listPropFlames(model)).toEqual([]);
    expect(findOwnLights(prop(model), [light])).toEqual([light]);
    expect(findBurning([prop(model), light], EMPTY_RUNTIME).props.has(model)).toBe(true);
  });

  it("темний кристал світить своїм тоном, а не чорним", () => {
    expect(buildPropLight(prop("crystalCluster", { tint: 0x35527d }), "light", true)!.color).toBe(0x6297e6);
    expect(buildPropLight(prop("crystalCluster", { tint: 0 }), "light", true)!.color).toBe(0x7fd8e6);
  });

  it("поворот і розмір предмета ведуть світло за полумʼям", () => {
    expect(buildPropLight(prop("oilLamp", { yaw: 90, scale: 2 }), "light")!.at).toEqual([714, 320, 2000]);
  });

  it("полумʼя видно, лише коли світло поруч увімкнене", () => {
    const candle = prop("candlestick");
    const light = buildPropLight(candle, "light") as LightNode;
    expect(findBurning([candle, light], EMPTY_RUNTIME).props.has(candle.id)).toBe(true);
    expect(findBurning([candle, light], { ...EMPTY_RUNTIME, lights: { light: "off" } }).props.size).toBe(0);
    expect(findBurning([candle, { ...light, isOff: true }], EMPTY_RUNTIME).props.size).toBe(0);
    expect(findBurning([candle, { ...light, at: [3000, 380, 2000] }], EMPTY_RUNTIME).props.size).toBe(0);
    expect(findBurning([candle], EMPTY_RUNTIME).props.size).toBe(0);
  });

  it("свічки світла не малюються вдруге поверх свічника, а чужий ліхтар поруч лишається собою", () => {
    const candle = prop("candlestick");
    const light = buildPropLight(candle, "light")!;
    expect([...findBurning([candle, light, { ...light, id: "lantern", style: "lantern" }, prop("table")], EMPTY_RUNTIME).carried]).toEqual(["light"]);
  });

  it.each([
    ["mill", () => buildWorldFromTemplate("mill").nodes], ["salt", () => buildWorldFromTemplate("salt").nodes],
    ...LIBRARY_ASSEMBLIES.map(({ name, build }) => [name, build] as const),
  ] as const)("«%s»: кожен свічник і кожне вогнище має своє світло", (_name, build) => {
    const nodes = build();
    const dark = nodes.filter((node): node is PropNode => node.kind === "prop" && listPropFlames(node.model).length > 0 && !findOwnLights(node, nodes).length);
    expect(dark.map(({ id, model }) => `${model} ${id}`)).toEqual([]);
  });
});
