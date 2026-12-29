import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { standOnSurface, tiltOnFloor } from "@/rules/world3d/edit/slope";
import { moveNodes, scaleNodes, turnNodes } from "@/rules/world3d/edit/transform";
import { EMPTY_RUNTIME, type PropNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findPropScale, findPropSize } from "@/rules/world3d/prop-size";
import { buildPropLight, findOwnLights } from "@/rules/world3d/prop-lights";
import { buildNodeSolids } from "@/rules/world3d/solids";
import { listWorldThings } from "@/rules/world3d/things";
import { buildCrate, buildTestSlab } from "./edit/helpers";

const STRETCH: [number, number] = [1.4, 0.7];
const buildProp = (model: string, patch: Partial<PropNode> = {}): PropNode => ({ id: "thing", kind: "prop", model, at: [0, 0, 0], yaw: 90, scale: 1.5, ...patch });
const stretch = (model: string, patch: Partial<PropNode> = {}) => buildProp(model, { stretch: STRETCH, ...patch });
const readSolid = (node: PropNode) => { const [{ halfX, halfZ, bottomBack, topBack }] = buildNodeSolids(node, EMPTY_RUNTIME); return [halfX * 2, topBack - bottomBack, halfZ * 2]; };
const readLift = (tilt: PropNode["tilt"], node: PropNode) => tiltOnFloor(node, tilt!).at[1];

describe("розтяг речі", () => {
  it("множить власні осі, а висоти не чіпає", () => {
    expect(findPropScale({ scale: 2 })).toEqual([2, 2, 2]);
    expect(findPropScale({ scale: 2, stretch: STRETCH })).toEqual([2.8, 2, 1.4]);
    expect(findPropSize(buildProp("table"))).toEqual([2700, 1170, 1350]);
    expect(findPropSize(stretch("table"))).toEqual([expect.closeTo(3780), 1170, expect.closeTo(945)]);
  });

  it.each([
    ["перешкода", readSolid],
    ["рамка в редакторі", (node: PropNode) => findNodeBox(node).size],
    ["найнижча точка нахиленої речі", (node: PropNode) => [readLift({ pitch: 0, roll: 90 }, node) * 2, 1170, readLift({ pitch: 90, roll: 0 }, node) * 2]],
  ])("%s росте разом із річчю, повернутою на 90°", (_, readSize) => {
    const [plain, wide] = [readSize(buildProp("table")), readSize(stretch("table"))];
    expect(Math.abs(wide[0] - plain[0] * 1.4)).toBeLessThanOrEqual(2);
    expect(wide[1]).toBeCloseTo(plain[1]);
    expect(Math.abs(wide[2] - plain[2] * 0.7)).toBeLessThanOrEqual(2);
  });

  it("кругла перешкода, розтягнута вздовж однієї осі, стає прямокутною", () => {
    const isRound = (patch: Partial<PropNode>) => buildNodeSolids(buildProp("barrel", patch), EMPTY_RUNTIME)[0].isRound;
    expect([isRound({}), isRound({ stretch: [1.2, 1.2] }), isRound({ stretch: STRETCH })]).toEqual([true, true, false]);
    expect(buildNodeSolids(buildProp("table", { stretch: [0.7, 1.4] }), EMPTY_RUNTIME)[0].isRound).toBe(false);
  });

  it("світло лишається при своєму полумʼї, а не там, де воно було б без розтягу", () => {
    const forge = stretch("forge");
    const light = buildPropLight(forge, "light")!;
    expect(light.at.map((value) => value + 0)).toEqual([Math.round(-420 * 1.5 * 0.7), 1725, 0]);
    expect(findOwnLights(forge, [light])).toEqual([light]);
    const candle = stretch("altar", { scale: 4 });
    const own = buildPropLight(candle, "light")!;
    expect(own.at[0]).toBe(60 * 4 * 0.7);
  });

  it("важіль береться там, де річ справді завбільшки з себе", () => {
    const readTouch = (node: PropNode) => listWorldThings([{ ...node, pulls: [] }], EMPTY_RUNTIME)[0].width;
    expect(readTouch(stretch("table", { scale: 2 }))).toBeCloseTo(900 * 2 * 0.7);
  });

  it("річ лягає на підлогу всією довжиною", () => {
    const space = { listAllSurfaces: () => [{ y: 200, id: "floor" }] } as never;
    const lying = stretch("log", { tilt: { pitch: 0, roll: 90 }, at: [0, 200, 0] });
    const halfWide = findPropSize(lying)[0] / 2;
    expect(standOnSurface(space, lying).at[1]).toBeCloseTo(200 + halfWide, -1);
  });

  it("сервер приймає розтяг від 0,6 до 1,6 і лише в речі", () => {
    const parse = (value: unknown) => parseWorldNode({ ...buildProp("table"), stretch: value });
    for (const fine of [[0.6, 1.6], [1.43, 1]]) expect(parse(fine)).toEqual(buildProp("table", { stretch: fine as [number, number] }));
    for (const wrong of [[0.59, 1], [1, 1.61], [1], [1, 1, 1], 1.2, null, ["1", 1], [Number.NaN, 1]]) expect(parse(wrong)).toBeNull();
    expect(parseWorldNode(buildProp("table"))).toEqual(buildProp("table"));
    for (const other of [buildTestSlab("slab"), buildCrate("crate")]) expect(parseWorldNode({ ...other, stretch: STRETCH }) === null).toBe(other.kind !== "prop");
  });

  it("переживає перенесення, поворот і зміну масштабу", () => {
    const table = stretch("table");
    const [moved] = moveNodes([table], [100, 0, 0]);
    const [turned] = turnNodes([table], [0, 0, 0], 45);
    const [scaled] = scaleNodes([table], [0, 0, 0], 2);
    expect([moved, turned, scaled].map((node) => (node as PropNode).stretch)).toEqual([STRETCH, STRETCH, STRETCH]);
    expect((scaled as PropNode).scale).toBe(3);
    expect(parseWorldNode(JSON.parse(JSON.stringify(scaled)))).toEqual(scaled);
  });
});

/// Масштаб без розтягу малює одну річ, а перешкодою робить іншу. Тут — місця, де він справді єдиний: висота, природа, хода самого масштабу.
const SCALE_ONLY: Record<string, number> = {
  "components/games/world3d/assets/placed-models.ts": 1, // власна модель майстра, не річ із набору
  "components/games/world3d/cutaway.ts": 3, // крони й висота підвісу
  "components/games/world3d/draw-vault.ts": 2, // висота колони
  "components/games/world3d/ground-map.ts": 3, // листя, крони, ширина витоптаної смуги
  "components/games/world3d/world-mesh.ts": 2, // висота колеса, докладність рослини
  "components/games/world3d/editor/tools/mount.ts": 1, // висота люстри
  "rules/world3d/prop-lights.ts": 1, // відстань, з якої світло належить речі
  "rules/world3d/edit/furnish-hall.ts": 1, // стіл, який щойно поставив редактор
  "rules/world3d/edit/river-source.ts": 1, // звірка, чи майстер не чіпав цей камінь: розтягнутий відпадає раніше
  "rules/world3d/edit/slope.ts": 1, // осадка човна
  "rules/world3d/edit/homestead.ts": 1, "rules/world3d/edit/scatter.ts": 1, "rules/world3d/edit/thicket.ts": 1, "rules/world3d/edit/transform.ts": 1, "rules/world3d/templates/salt.ts": 2,
};
const SIZE_READ = /\b(node|prop|table)\.scale\b|(findPropSpec\([^)]*\)|WORLD_PROPS\[[^\]]+\])[!?]*\.size\b[^;]*\bscale\b/;

it("розмір речі рахує лише prop-size.ts", () => {
  const found: Record<string, number> = {};
  for (const home of ["components/games/world3d", "rules/world3d"]) for (const file of readdirSync(`src/${home}`, { recursive: true, encoding: "utf8" })) {
    if (!/\.ts$/.test(file) || file === "prop-size.ts") continue;
    const count = readFileSync(`src/${home}/${file}`, "utf8").split("\n").filter((line) => SIZE_READ.test(line)).length;
    if (count) found[`${home}/${file}`] = count;
  }
  expect(found, "нове місце бере scale без stretch: візьми findPropSize чи findPropScale або допиши сюди причину").toEqual(SCALE_ONLY);
});
