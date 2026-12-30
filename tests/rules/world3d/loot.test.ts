import { describe, expect, it } from "vitest";
import { asksGmForLoot, describeDisguise, describeLootName, findDefaultLook, findLootSpot, findLyingAt, isLootAllowed, isLootHolder, isLootLook, isLootThing, listLootOf, listLootThings, toLootThing, type LootView } from "@/rules/world3d/loot";
import type { PropNode } from "@/rules/world3d/nodes";
import { parseWorldCommand } from "@/rules/world3d/protocol";

const buildProp = (id: string, model: string, at: [number, number, number]) : PropNode => ({ id, kind: "prop", at, yaw: 0, model, scale: 1 });
const chest = buildProp("chest-1", "chest", [1000, 0, 2000]);
const loot = { at: [0, 0, 0] as [number, number, number], nodeId: "chest-1" };

describe("де лежить здобич", () => {
  it("річ у скрині їде за скринею", () => {
    expect(findLootSpot(loot, [chest], [chest])).toEqual({ at: [1000, 0, 2000], nodeId: "chest-1" });
  });
  it("прибрали декоративну модель скрині — річ лишилася там, де та стояла, і лише одна", () => {
    expect(findLootSpot(loot, [], [])).toEqual({ at: [0, 0, 0], nodeId: null });
  });
  it("таємна скриня ховає й те, що в ній", () => {
    expect(findLootSpot(loot, [chest], [])).toBeNull();
  });
  it("річ на підлозі нікого не питає", () => {
    expect(findLootSpot({ ...loot, nodeId: null }, [chest], [])).toEqual({ at: [0, 0, 0], nodeId: null });
  });
  it("річ лежить на тому, що бачить глядач: без опори падає, а разом зі схованою опорою зникає", () => {
    const ground = (...tops: number[]) => ({ listSurfaces: () => tops.map((y) => ({ y, supportId: "floor", isDifficult: false, slope: 0 })) });
    const find = (y: number, shown: number[], unseen: number[] = []) => findLyingAt([500, y, 700], ground(...shown), () => ground(...unseen));
    expect(find(3000, [0, 3000])).toEqual([500, 3000, 700]);
    expect(find(3000, [0], [3000])).toBeNull();
    expect(find(3000, [0.4, 6000])).toEqual([500, 0, 700]);
    expect(find(3000, [0, 3000], [-2000])).toEqual([500, 3000, 700]);
    expect(find(3000, [])).toEqual([500, 3000, 700]);
  });
  it("класти можна в скриню, а не в стіл", () => {
    expect(isLootHolder(chest)).toBe(true);
    expect(isLootHolder(buildProp("table-1", "table", [0, 0, 0]))).toBe(false);
    expect(isLootHolder(undefined)).toBe(false);
  });
  it("здобич тримають і припаси, і меблі з позначкою holds", () => {
    const held = ["barrel", "crate", "wardrobe", "cupboard", "bookcase", "coffin", "ironChest", "stoneChest", "strongbox", "treasureChest"];
    expect([...held, "bed", "oak"].filter((model) => isLootHolder(buildProp("prop-1", model, [0, 0, 0])))).toEqual(held);
  });
  it("кожна скриня — одна річ для дотику, скільки б у ній не лежало; просто неба — кожна своя", () => {
    const lay = (id: number, nodeId: string | null) => ({ id, at: [0, 0, 0], nodeId, name: "Довгий меч", quantity: id === 3 ? 2 : 1 }) as unknown as LootView;
    const items = [lay(1, "chest-1"), lay(2, "chest-1"), lay(3, null), lay(4, null)];
    const things = listLootThings([chest, buildProp("table-1", "table", [0, 0, 0]), { ...chest, id: "chest-2", name: "Скриня мірошника" }], items);
    expect(things.map(({ key, name }) => [key, name])).toEqual([["loot:3", "Довгий меч ×2"], ["loot:4", "Довгий меч"], ["chest-1", "Скриня"], ["chest-2", "Скриня мірошника"]]);
    expect(things.map((thing) => listLootOf(thing, items).map(({ id }) => id))).toEqual([[3], [4], [1, 2], []]);
    expect(things.every(isLootThing)).toBe(true);
  });
  it("скриня-важіль тягнеться, а не відкривається; що в ній лежало, беруть поруч", () => {
    const lever: PropNode = { ...chest, pulls: ["wall:door"] };
    expect([lever, { ...chest, pulls: [] }].some(isLootHolder)).toBe(false);
    const items = [{ id: 7, at: chest.at, nodeId: chest.id, name: "Кинджал", quantity: 1 } as unknown as LootView];
    const things = listLootThings([lever], items);
    expect(things).toMatchObject([{ key: "loot:7", nodeId: "chest-1", at: [1000, 200, 2000] }]);
    expect(listLootOf(things[0], items)).toEqual(items);
  });
  it("вміст скрині-важеля сервер і далі рахує вмістом: здалеку його не видно", () => {
    const lever: PropNode = { ...chest, pulls: ["wall:door"] };
    expect(findLootSpot(loot, [lever], [lever])).toEqual({ at: [1000, 0, 2000], nodeId: "chest-1" });
    expect(findLootSpot(loot, [lever], [])).toBeNull();
  });
  it("руку тягнуть до речі над підлогою, а не крізь неї", () => {
    expect(toLootThing("loot:1", "Меч", { at: [0, 0, 0], nodeId: null })).toMatchObject({ kind: "light", at: [0, 200, 0], nodeId: "loot:1" });
    expect(toLootThing("loot:1", "Меч", { at: [0, 0, 0], nodeId: "chest-1" })).toMatchObject({ at: [0, 500, 0], nodeId: "chest-1" });
  });
});

describe("кому й на яких умовах", () => {
  it("порожній перелік — усім, інакше лише названим", () => {
    expect(isLootAllowed({ allowedMemberIds: [] }, 5)).toBe(true);
    expect(isLootAllowed({ allowedMemberIds: [4] }, 5)).toBe(false);
    expect(isLootAllowed({ allowedMemberIds: [4, 5] }, 5)).toBe(true);
  });
  it("невпізнане і застережене чекає на майстра", () => {
    expect(asksGmForLoot({ isUnidentified: true, needsApproval: false })).toBe(true);
    expect(asksGmForLoot({ isUnidentified: false, needsApproval: true })).toBe(true);
    expect(asksGmForLoot({ isUnidentified: false, needsApproval: false })).toBe(false);
  });
});

describe("назва й вигляд", () => {
  it("невпізнане без назви від майстра описує лише вигляд", () => {
    expect(describeDisguise(null, "potion")).toBe("Невідома річ: пляшечка");
    expect(describeDisguise("  ", "jewel")).toBe("Невідома річ: прикраса");
    expect(describeDisguise("Каламутна рідина", "potion")).toBe("Каламутна рідина");
  });
  it("вигляд за типом предмета", () => {
    expect([findDefaultLook("weapon"), findDefaultLook("magic", "STAFF"), findDefaultLook("magic", "WONDROUS_ITEM"), findDefaultLook("magic")]).toEqual(["weapon", "weapon", "bundle", "bundle"]);
    expect([isLootLook("scroll"), isLootLook("toString")]).toEqual([true, false]);
  });
  it("кількість видно лише в стосу", () => {
    expect([describeLootName("Стріла", 1), describeLootName("Стріла", 12)]).toEqual(["Стріла", "Стріла ×12"]);
  });
});

describe("команди здобичі", () => {
  const commandId = "123e4567-e89b-42d3-a456-426614174000";
  const take = { v: 1, commandId, kind: "loot-take", actor: { kind: "hero", memberId: 3 }, lootId: 7, quantity: 1 };
  it("бере лише герой і лише додатну кількість", () => {
    expect(parseWorldCommand(take)).toEqual(take);
    expect(parseWorldCommand({ ...take, quantity: 0 })).toBeNull();
    expect(parseWorldCommand({ ...take, actor: { kind: "creature", creatureId: 3 } })).toBeNull();
  });
  it("майстер міняє лише названі умови", () => {
    const change = { v: 1, commandId, kind: "loot-change", lootId: 7, change: { isHidden: false } };
    expect(parseWorldCommand(change)).toEqual(change);
  });
});
