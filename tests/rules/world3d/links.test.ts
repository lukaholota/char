import { describe, expect, it } from "vitest";
import { inspectWorld } from "@/rules/world3d/inspect";
import { inspectLinks } from "@/rules/world3d/links";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, isCurtainDrawn, type PropNode, type WallNode, type WallOpening, type WorldNode, type WorldRuntime, type ZoneNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";

const place = { at: [0, 0, 0] as [number, number, number], yaw: 0 };
const buildZone = (id: string, rest: Partial<ZoneNode>): ZoneNode => ({ id, kind: "zone", ...place, size: [2000, 2000, 2000], use: "note", ...rest });
const window: WallOpening = { id: "glass", kind: "window", at: 0, width: 900, height: 900, sill: 900, hasCurtain: true, isCurtained: true };
const wall: WallNode = { id: "wall", kind: "wall", ...place, size: [6000, 3000, 300], material: "brick", openings: [window, { id: "gap", kind: "arch", at: 2000, width: 900, height: 2000, sill: 0 }, { id: "door", kind: "door", at: -2000, width: 900, height: 2000, sill: 0 }] };
const hatch: WorldNode = { id: "hatch", kind: "hatch", ...place, size: [1000, 100, 1000], material: "planks" };
const lamp: WorldNode = { id: "lamp", kind: "light", ...place, style: "torch", color: 1, power: 2, reach: 900 };
const buildLever = (pulls?: string[]): PropNode => ({ id: "lever", kind: "prop", ...place, model: "chest", scale: 1, ...(pulls ? { pulls } : {}) });
const trap = buildZone("pit", { use: "trap", name: "Яма", trap: { save: "DEX", dc: 13, damage: { count: 2, sides: 6, bonus: 1, type: "PIERCING" }, isHalfOnSave: true, condition: "prone" } });
const findTexts = (...nodes: WorldNode[]) => inspectLinks(nodes).map(({ level, text, nodeId }) => `${nodeId}/${level}: ${text}`);

describe("нові поля світу проходять збереження", () => {
  const nodes: WorldNode[] = [
    wall, trap, buildLever(["wall:door", "hatch", "lamp"]), buildZone("gate", { use: "portal", target: { zone: "pit" } }), buildZone("way", { use: "exit", target: { scene: 7 } }), buildZone("bare", { use: "trap", trap: {} }),
    { id: "helix", kind: "stairs", ...place, size: [2400, 3000, 2400], material: "ashlar", turn: "spiralLeft" },
  ];
  it.each(nodes.map((node) => [node.id, node] as const))("%s", (_id, node) => expect(parseWorldNode(JSON.parse(JSON.stringify(node)))).toEqual(node));

  it.each([
    ["ціль одразу в зону й сцену", { ...trap, target: { zone: "pit", scene: 7 } }],
    ["СК поза межами", { ...trap, trap: { dc: 41 } }],
    ["кубик, якого немає", { ...trap, trap: { damage: { count: 1, sides: 7 } } }],
    ["невідомий стан", { ...trap, trap: { condition: "sleepy" } }],
    ["код у пастці", { ...trap, trap: { script: "x" } }],
    ["той самий ключ двічі", buildLever(["hatch", "hatch"])],
    ["ключ не за зразком", buildLever(["wall:door:x"])],
    ["забагато цілей", buildLever(Array.from({ length: 13 }, (_, index) => `lamp-${index}`))],
  ])("відкидає: %s", (_name, node) => expect(parseWorldNode(node)).toBeNull());
});

describe("перевірка цілей у чернетці", () => {
  it.each([[{ save: "DEX" as const }], [{ dc: 13 }]])("рятунок і СК лише разом: %o", (half) => {
    expect(findTexts({ ...trap, trap: half })).toEqual(["pit/error: Яма: рятунок і СК вказують лише разом"]);
  });

  it("справні цілі мовчать, а старі зони й предмети не перевіряються", () => {
    expect(findTexts(buildZone("gate", { use: "portal", target: { zone: "pit" } }), trap, buildZone("way", { use: "exit", target: { scene: 7 } }), wall, hatch, lamp, buildLever(["wall:door", "wall:glass", "hatch", "lamp"]), buildZone("old", {}), { ...buildLever(), id: "chest" })).toEqual([]);
  });

  it("неіснуюча, власна чи чужого виду ціль — зрозуміла помилка", () => {
    expect(findTexts(buildZone("a", { use: "portal", target: { zone: "gone" } }))).toEqual(["a/error: Портал: зони, куди веде, більше немає"]);
    expect(findTexts(buildZone("a", { use: "descent", name: "Жолоб", target: { zone: "a" } }))).toEqual(["a/error: Жолоб: веде сам у себе"]);
    expect(findTexts(buildZone("a", { use: "descent", target: { zone: "hatch" } }), hatch)).toEqual(["a/error: Спуск: зони, куди веде, більше немає"]);
    expect(findTexts(buildZone("a", { use: "portal", target: { scene: 7 } }))).toEqual(["a/error: Портал: веде в зону цього світу, а вказано сцену"]);
    expect(findTexts(buildZone("a", { use: "exit", target: { zone: "pit" } }), trap)).toEqual(["a/error: Вихід: вихід веде в сцену, а вказано зону"]);
  });

  it("без цілі лише попереджає: копія кампанії має лишатися придатною до публікації", () => {
    expect(findTexts(buildZone("a", { use: "exit" }), buildLever([]))).toEqual(["a/warning: Вихід: не вказано, куди веде", "lever/warning: Важіль: нічого не перемикає"]);
  });

  it("другому порталу пари ціль не потрібна, а з кількох називає той, куди вертає", () => {
    const [one, other, hub] = [buildZone("b", { use: "portal", target: { zone: "hub" } }), buildZone("a", { use: "portal", name: "Дзеркало", target: { zone: "hub" } }), buildZone("hub", { use: "portal" })];
    expect(findTexts(one, hub)).toEqual([]);
    expect(findTexts(one, hub, other)).toEqual(["hub/warning: Портал: сюди ведуть кілька порталів, назад — лише до «Дзеркало»"]);
    expect(findTexts(hub)).toEqual(["hub/warning: Портал: не вказано, куди веде"]);
    expect(findTexts({ ...one, use: "descent" }, hub)).toEqual(["hub/warning: Портал: не вказано, куди веде"]);
  });

  it("важіль не перемикає ні арки, ні зниклого", () => {
    const broken = "lever/error: Важіль: однієї з речей, які він перемикає, більше немає";
    expect(findTexts(wall, buildLever(["wall:gap"]))).toEqual([broken]);
    expect(findTexts(wall, buildLever(["wall:door", "wall:gone"]))).toEqual([broken]);
  });

  it("помилка цілі доходить до перевірки перед публікацією", () => {
    const nodes = [buildZone("a", { use: "portal", target: { zone: "gone" } })];
    expect(inspectWorld({ settings: DEFAULT_WORLD_SETTINGS, nodes }).map(({ nodeId }) => nodeId)).toContain("a");
  });
});

describe("штора", () => {
  const runtime: WorldRuntime = { ...EMPTY_RUNTIME, curtains: { "wall:glass": "open" } };
  it("стан партії важливіший за початковий, а без штори чи не на вікні її немає", () => {
    expect([isCurtainDrawn(wall, window, EMPTY_RUNTIME), isCurtainDrawn(wall, window, runtime)]).toEqual([true, false]);
    expect(isCurtainDrawn(wall, { ...window, isCurtained: undefined }, { ...EMPTY_RUNTIME, curtains: { "wall:glass": "drawn" } })).toBe(true);
    expect([{ ...window, isCurtained: undefined }, { ...window, hasCurtain: undefined }, { ...window, kind: "arch" as const }].some((opening) => isCurtainDrawn(wall, opening, EMPTY_RUNTIME))).toBe(false);
  });
});

describe("гравець не дізнається про пастку, ціль і важіль", () => {
  const nodes = [wall, hatch, trap, { ...buildLever(["hatch"]), name: "Важіль до ями" }, buildZone("gate", { use: "portal", target: { zone: "pit" } })];
  const project = (runtime: WorldRuntime) => projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes }, runtime);
  const armed: WorldRuntime = { ...EMPTY_RUNTIME, curtains: { "wall:glass": "open", "wall:gone": "open" }, requests: { "hero:1": "way" }, barred: ["wall:door"] };

  it.each([
    ["заряджена", armed],
    ["майстер вирішує", { ...armed, traps: { pit: { state: "waiting", actors: ["hero:1"], callId: "call-1" } } }],
    ["не спрацювала", { ...armed, traps: { pit: { state: "missed" } } }],
  ] satisfies [string, WorldRuntime][])("%s: у даних гравця її немає", (_name, runtime) => {
    const shown = project(runtime);
    expect(JSON.stringify(shown)).not.toMatch(/pit|trap|Яма|DEX|PIERCING|prone|target|requests|barred|call-1|hero:1|Важіль|gone/);
    expect(shown.document.nodes.find(({ id }) => id === "lever")).toMatchObject({ pulls: [] });
    expect(shown.runtime).toEqual({ ...EMPTY_RUNTIME, curtains: { "wall:glass": "open" } });
  });

  it("таємний важіль не доходить зовсім, доки майстер не покаже", () => {
    const secret = { ...buildLever(["hatch"]), isSecret: true as const };
    const find = (runtime: WorldRuntime) => projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes: [hatch, secret] }, runtime).document.nodes.find(({ id }) => id === "lever");
    expect(find(armed)).toBeUndefined();
    expect(find({ ...armed, revealed: ["lever"] })).toMatchObject({ pulls: [] });
  });

  it.each([
    ["спрацювала", { ...armed, traps: { pit: { state: "sprung" } } }],
    ["майстер показав сам", { ...armed, revealed: ["pit"] }],
  ] satisfies [string, WorldRuntime][])("%s: видно саму зону, але не її числа", (_name, runtime) => {
    const shown = project(runtime);
    expect(shown.document.nodes.find(({ id }) => id === "pit")).toEqual(buildZone("pit", { use: "trap" }));
    expect(JSON.stringify(shown)).not.toMatch(/DEX|PIERCING|prone|Яма|traps/);
  });
});
