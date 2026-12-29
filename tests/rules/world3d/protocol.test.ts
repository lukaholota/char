import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { inspectWorld } from "@/rules/world3d/inspect";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { buildActorKey, parseDraftSave, parseWorldCommand, refuseCommand } from "@/rules/world3d/protocol";
import { WAYPOINTS_LIMIT } from "@/rules/world3d/path";
import { isWorldTemplate, WORLD_TEMPLATES } from "@/rules/world3d/template-names";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { buildTurnKey, findFacing, findMoveBudgetMm, findMoveDurationMs } from "@/rules/world3d/turn";

const base = () => ({ v: 1, commandId: randomUUID() });
const hero = { kind: "hero", memberId: 12 } as const;
const zone = { id: "gate", kind: "zone", at: [0, 0, 0], yaw: 0, size: [3000, 3000, 3000], use: "entrance" };

describe("команди світу", () => {
  it("приймає рух і двері, а зайве, чужу версію й дробові міліметри відкидає", () => {
    const move = { ...base(), kind: "move", actor: hero, expect: { actorRev: 1, geometryKey: "abc" }, goal: [1000, 0, -2000], mode: "walk" };
    expect(parseWorldCommand(move)).toEqual(move);
    expect(parseWorldCommand({ ...base(), kind: "opening", key: "wall:door", state: "open" })).not.toBeNull();
    expect(parseWorldCommand({ ...base(), kind: "budget", actor: hero, change: "dash" })).not.toBeNull();
    expect(parseWorldCommand({ ...base(), kind: "budget", actor: hero, change: "fly" })).toBeNull();
    expect(parseWorldCommand({ ...move, v: 2 })).toBeNull();
    expect(parseWorldCommand({ ...move, goal: [0.5, 0, 0] })).toBeNull();
    expect(parseWorldCommand({ ...move, commandId: "1" })).toBeNull();
    expect(parseWorldCommand(null)).toBeNull();
  });

  it("прикликання шле герой, і завжди з названими закляттям та істотою", () => {
    const summon = { ...base(), kind: "summon", actor: hero, spellEngName: "Find Familiar", creatureKey: "owl", goal: [0, 0, 0] };
    expect(parseWorldCommand(summon)).toEqual(summon);
    for (const broken of [{ actor: { kind: "creature", creatureId: 3 } }, { spellEngName: "" }, { creatureKey: "" }, { creatureKey: "o".repeat(81) }, { goal: [0.5, 0, 0] }]) expect(parseWorldCommand({ ...summon, ...broken })).toBeNull();
  });

  it("рух приймає проміжні точки, але не безмежно", () => {
    const move = { ...base(), kind: "move", actor: hero, expect: { actorRev: 1, geometryKey: "abc" }, goal: [1000, 0, 0], mode: "walk" };
    const via = Array.from({ length: WAYPOINTS_LIMIT }, (_, index) => [index, 0, 0]);
    expect(parseWorldCommand({ ...move, via })).toEqual({ ...move, via });
    expect(parseWorldCommand({ ...move, via: [...via, [0, 0, 0]] })).toBeNull();
    expect(parseWorldCommand({ ...move, via: [[0.5, 0, 0]] })).toBeNull();
  });

  it("телепорт, поштовх і груповий рух: лише повні й розумні дані", () => {
    const creature = { kind: "creature", creatureId: 4 };
    const teleport = { ...base(), kind: "teleport", actor: hero, goal: [0, 0, 0], spell: "misty-step" };
    const push = { ...base(), kind: "push", actor: creature, from: [0, 0, 0], feet: 15 };
    const gather = { ...base(), kind: "gather", actors: [hero, creature], goal: [0, 0, 0] };
    for (const command of [teleport, push, gather]) expect(parseWorldCommand(command)).toEqual(command);
    for (const broken of [{ ...teleport, spell: "" }, { ...push, feet: 7 }, { ...push, feet: 0 }, { ...gather, actors: [hero] }, { ...gather, actors: [hero, hero] }]) expect(parseWorldCommand(broken)).toBeNull();
  });

  it("ключ учасника розрізняє героя й істоту з однаковим id, а відмова має текст", () => {
    expect([buildActorKey(hero), buildActorKey({ kind: "creature", creatureId: 12 })]).toEqual(["hero:12", "creature:12"]);
    expect(refuseCommand("locked")).toEqual({ ok: false, reason: "locked", message: "Замкнено" });
  });
});

describe("збереження чернетки", () => {
  it("розбирає додавання, видалення й налаштування", () => {
    const parsed = parseDraftSave({ edits: [{ nodeId: "gate", baseRevision: null, doc: zone }, { nodeId: "old", baseRevision: 3, doc: null }], settings: buildWorldFromTemplate("empty").settings });
    expect(parsed?.edits).toEqual([{ nodeId: "gate", baseRevision: null, doc: zone }, { nodeId: "old", baseRevision: 3, doc: null }]);
    expect(parsed?.settings?.weather).toBe("clear");
    expect(parseDraftSave({ edits: [] })).toEqual({ edits: [], settings: null, settingsRevision: null });
    expect(parseDraftSave({ edits: [], settingsRevision: 4 })?.settingsRevision).toBe(4);
    expect(parseDraftSave({ edits: [], settingsRevision: 0 })).toBeNull();
  });

  it.each([
    ["вузол під чужим id", { edits: [{ nodeId: "other", baseRevision: null, doc: zone }] }],
    ["видалення невідомого", { edits: [{ nodeId: "gate", baseRevision: null, doc: null }] }],
    ["двічі той самий вузол", { edits: [{ nodeId: "gate", baseRevision: 1, doc: zone }, { nodeId: "gate", baseRevision: 1, doc: null }] }],
    ["зламаний вузол", { edits: [{ nodeId: "gate", baseRevision: null, doc: { ...zone, use: "teleport" } }] }],
    ["зламані налаштування", { edits: [], settings: { hour: 99 } }],
    ["не чернетка", "світ"],
  ])("відкидає: %s", (_name, value) => {
    expect(parseDraftSave(value)).toBeNull();
  });
});

describe("рух у ході", () => {
  const speeds = { walk: 30, fly: 60, climb: 40, swim: 0 };
  it("бере межу за способом руху, а знерухомлений не рухається", () => {
    expect(findMoveBudgetMm(speeds, "walk", [])).toBe(9144);
    expect(findMoveBudgetMm(speeds, "fly", [])).toBe(18_288);
    expect(findMoveBudgetMm(speeds, "climb", [])).toBe(12_192);
    expect(findMoveBudgetMm(speeds, "swim", ["poisoned"])).toBe(9144);
    expect(findMoveBudgetMm(speeds, "walk", ["restrained"])).toBe(0);
  });

  it("рахує ключ ходу, тривалість і поворот", () => {
    expect(buildTurnKey(2, 7)).toBe("2:7");
    expect(findMoveDurationMs(3600, "walk")).toBe(1000);
    expect([findMoveDurationMs(1, "walk"), findMoveDurationMs(900_000, "walk")]).toEqual([250, 9000]);
    expect([findFacing([0, 0, 0], [0, 0, 100], 5), findFacing([0, 0, 0], [100, 0, 0], 5), findFacing([0, 0, 0], [-100, 0, 0], 5), findFacing([0, 0, 0], [0, 900, 0], 5)]).toEqual([0, 90, 270, 5]);
  });
});

describe("шаблони світу", () => {
  it.each(WORLD_TEMPLATES)("%s публікується без помилок і читається тим самим розбором", (template) => {
    const world = buildWorldFromTemplate(template);
    expect(inspectWorld(world).filter((problem) => problem.level === "error")).toEqual([]);
    expect(world.nodes.map((node) => parseWorldNode(JSON.parse(JSON.stringify(node))))).toEqual(world.nodes);
    expect(parseWorldSettings(world.settings)).toEqual(world.settings);
    expect(isWorldTemplate(template)).toBe(true);
  });

  it("невідомого шаблону немає", () => expect(isWorldTemplate("castle")).toBe(false));
});

it("відповідь на пастку: чотири слова, і жодного іншого", () => {
  const parse = (answer: string) => parseWorldCommand({ ...base(), kind: "trap", zoneId: "gate", answer });
  for (const answer of ["sprung", "missed", "rearm", "show"]) expect(parse(answer)).toMatchObject({ kind: "trap", answer });
  expect(parse("armed")).toBeNull();
});
