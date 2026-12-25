import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
/// Межа 30 команд за 10 с спільна для всіх пар; її саму перевіряє інший тест.
vi.mock("@/server/game-sessions/game-session-limits", async (load) => ({ ...(await load<object>()), tryTakeWorldCommandSlot: () => true }));

import * as fileRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/assets/[assetId]/[version]/[file]/route";
import * as lookRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/look/route";
import * as modelRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/model/route";
import * as explorationRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/exploration/route";
import * as lootRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/loot/route";
import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import * as grantRoute from "@/app/api/game-sessions/[id]/world-assets/[assetId]/route";
import * as campaignRoute from "@/app/api/game-sessions/[id]/world-assets/route";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { buildWallVolume, findWall } from "@/rules/world3d/spells/wall-forms";
import type { Vec3Mm } from "@/rules/world3d/units";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, CHEST, look, resetWorlds, send, type Draftless } from "./game-world-setup";
import { createTable, FAR, findMagic, findWeapon, placeLoot, prepareSecretCast, putNodes } from "./game-world-table";
import { addModel, changeGrant, openAssetFolder, placed } from "./world-asset-setup";
import { buildRoll, call, openTab, post, postRoll, readJournal, type HttpReply } from "./world-http-setup";

vi.setConfig({ testTimeout: 120_000 });
const folder = openAssetFolder("http-secrets-test");

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  vi.stubEnv("WORLD_ASSET_DIR", folder.path);
  await resetWorlds();
  folder.clear();
});
afterAll(async () => {
  folder.close();
  await disconnectDatabase();
});

const SECRET = "zmiina-taiemnytsia";
const MISSING = 999_999;
const CELLAR: Vec3Mm = [-4000, -3000, -8000];
const [FAR_CHEST, YARD_WALL] = ["far-chest", "yard-wall"];
const WALL_OF_FORCE = buildWallVolume(findWall("RULES_2014", "wall-of-force")!.forms[0], [[-18_000, 0, 8000], [-12_000, 0, 8000]]);
type Command = Draftless<WorldCommand>;
const asPlayer = (kind: Command["kind"], fields: object) => ({ kind, ...fields }) as Command;

/// Усе, що майстер може сховати: вузли, двері, модель, істота, зона, речі, чужий запит і власні кидки.
async function openSecretTable() {
  const { mill, arwen, borin } = await createTable();
  const { gm } = mill;
  const model = await addModel(gm.id);
  await prisma.worldAsset.update({ where: { id: model.assetId }, data: { name: SECRET } });
  expect(await changeGrant("PUT", mill.sessionId, gm.id, model.assetId)).toBe(200);
  const nodes: WorldNode[] = [
    { ...CHEST, id: FAR_CHEST, at: [...FAR] },
    { ...CHEST, id: `${SECRET}-chest`, name: SECRET, isSecret: true },
    { id: `${SECRET}-lamp`, kind: "light", at: [-16_000, 1500, 6000], yaw: 0, style: "lantern", color: 0xffffff, power: 40, reach: 8000, isSecret: true },
    { id: `${SECRET}-hatch`, kind: "hatch", at: [-20_000, 0, 3000], yaw: 0, size: [1300, 90, 1300], material: "darkwood", isSecret: true },
    { id: YARD_WALL, kind: "wall", at: [-22_000, 0, 9000], yaw: 0, size: [4000, 3000, 300], material: "stone", openings: [{ id: `${SECRET}-door`, kind: "door", at: 0, width: 1100, height: 2100, sill: 0, isSecret: true }] },
    placed(model, `${SECRET}-statue`, { at: [-20_000, 0, 6000], isSecret: true }),
  ];
  await putNodes(mill, nodes);

  const goblin = await addGoblin(mill, [-15_000, 0, 6800]);
  await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: ["invisible"], customName: SECRET } });
  expect(await send(mill, gm.id, { kind: "zone-cast", actor: goblin, spell: "wall-of-force", volume: WALL_OF_FORCE, rollKey: null })).toMatchObject({ ok: true });
  const { id: zoneId } = await prisma.gameWorldZone.findFirstOrThrow();

  const ring = await findMagic({ itemType: "RING" });
  const { name: ringName } = await prisma.magicItem.findUniqueOrThrow({ where: { magicItemId: ring.id } });
  const [hidden, inSecretChest, inFarChest] = [
    await placeLoot(mill, ring, { isHidden: true, disguise: SECRET }),
    await placeLoot(mill, ring, { nodeId: `${SECRET}-chest` }),
    await placeLoot(mill, ring, { nodeId: FAR_CHEST }),
  ];
  const unknown = await placeLoot(mill, ring, { isUnidentified: true });
  expect(await send(mill, borin.userId, { kind: "loot-take", actor: borin.actor, lootId: unknown, quantity: 1 })).toMatchObject({ ok: true });
  const { id: requestId } = await prisma.gameWorldLootRequest.findFirstOrThrow();

  const rolls = (["SECRET", "SELF", "GM"] as const).map((visibility) => buildRoll(SECRET, visibility));
  for (const roll of rolls) expect((await postRoll(mill, gm.id, roll)).status).toBe(200);
  const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: (await findWeapon("LONGSWORD")).id } });
  await prisma.persSpell.create({ data: { persId: arwen.persId, learnedAtLevel: 3, spellId: (await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName: "Wall of Force", ruleset: "RULES_2014" } } })).spellId } });
  return { mill, arwen, borin, model, goblin, zoneId, loot: { hidden, inSecretChest, inFarChest }, requestId, rollKeys: rolls.map(({ idempotencyKey }) => idempotencyKey), item: { kind: "weapon" as const, id: persWeaponId }, ringName };
}
type SecretTable = Awaited<ReturnType<typeof openSecretTable>>;

function listCommandPairs({ arwen, borin, goblin, zoneId, loot, requestId, rollKeys, item }: SecretTable): [string, Command, Command][] {
  const { actor } = arwen;
  const nobody = { kind: "creature", creatureId: MISSING };
  const pair = (name: string, kind: Command["kind"], fields: object, secret: object, invented: object): [string, Command, Command] => [`${kind}: ${name}`, asPlayer(kind, { ...fields, ...secret }), asPlayer(kind, { ...fields, ...invented })];
  const cast = { actor, spell: "wall-of-force", volume: WALL_OF_FORCE };
  return [
    ...Object.entries(loot).map(([name, lootId]) => pair(name, "loot-take", { actor, quantity: 1 }, { lootId }, { lootId: MISSING })),
    pair("таємна скриня", "loot-drop", { actor, item, quantity: 1 }, { nodeId: `${SECRET}-chest` }, { nodeId: "nothing-here" }),
    pair("невидимий одержувач", "loot-give", { actor, item, quantity: 1 }, { toMemberId: borin.memberId }, { toMemberId: MISSING }),
    ...[true, false].map((isAccepted) => pair(`чужий запит, ${isAccepted}`, "loot-answer", { isAccepted }, { requestId }, { requestId: MISSING })),
    pair("прихована річ", "loot-remove", {}, { lootId: loot.hidden }, { lootId: MISSING }),
    pair("прихована річ", "loot-change", { change: { isHidden: false } }, { lootId: loot.hidden }, { lootId: MISSING }),
    pair("потаємні двері", "opening", { state: "open" }, { key: `${YARD_WALL}:${SECRET}-door` }, { key: `${YARD_WALL}:nothing-here` }),
    pair("таємний люк", "opening", { state: "open" }, { key: `${SECRET}-hatch` }, { key: "nothing-here" }),
    pair("таємний ліхтар", "light", { state: "off" }, { nodeId: `${SECRET}-lamp` }, { nodeId: "nothing-here" }),
    pair("таємний вузол", "reveal", { isRevealed: true }, { key: `${SECRET}-chest` }, { key: "nothing-here" }),
    pair("невидима істота", "push", { from: [-15_000, 0, 5400], feet: 5 }, { actor: goblin }, { actor: nobody }),
    pair("таємна зона", "zone-remove", {}, { zoneId }, { zoneId: MISSING }),
    pair("таємна зона", "zone-move", { goal: [-15_000, 0, 6000] }, { zoneId }, { zoneId: MISSING }),
    pair("таємна зона", "zone-show", { isShown: true }, { zoneId }, { zoneId: MISSING }),
    pair("невидимий заклинач", "zone-cast", { ...cast, rollKey: null }, { actor: goblin }, { actor: nobody }),
    ...rollKeys.map((rollKey, index) => pair(`чужий кидок ${index}`, "zone-cast", cast, { rollKey }, { rollKey: randomUUID() })),
  ];
}

describe("T06: гравець і таємне через справжні маршрути", () => {
  it("на команду про таємне відповідь та сама, що й про вигадане, і світ лишається незмінним", async () => {
    const table = await openSecretTable();
    const { mill, arwen, borin } = table;
    await prisma.gameSessionMember.update({ where: { id: borin.memberId }, data: { conditions: ["invisible"] } });
    const before = await prisma.gameWorld.findFirstOrThrow();
    for (const [name, secret, invented] of listCommandPairs(table)) {
      const [real, fake] = [await post(mill, arwen.userId, secret), await post(mill, arwen.userId, invented)];
      expect(real, name).toEqual(fake);
      expect(JSON.parse(real.text), name).toMatchObject({ ok: false });
      expect(real.text, name).not.toContain(SECRET);
    }
    expect(await prisma.gameWorld.findFirstOrThrow()).toEqual(before);
  });

  it("річ, якої не бачать очі героя, відповідає як вигадана; видима, але далека — «задалеко»", async () => {
    const { mill, arwen } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    const [inCellar, across] = [await placeLoot(mill, sword, { at: [...CELLAR] }), await placeLoot(mill, sword, { at: [...FAR] })];
    const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...(await look(mill, mill.gm.id)).document!.settings, sight: "heroes", hour: 12 });
    if (!saved.ok) throw new Error(saved.reason);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
    const take = (lootId: number) => post(mill, arwen.userId, { kind: "loot-take", actor: arwen.actor, lootId, quantity: 1 });
    expect((await look(mill, arwen.userId)).loot.items.map(({ id }) => id)).toEqual([across]);
    expect(await take(inCellar)).toEqual(await take(MISSING));
    expect(JSON.parse((await take(across)).text)).toMatchObject({ reason: "too_far" });
  });

  it("чужі герої, моделі, файли й істоти: на читання і зміну відповідь та сама, що й про вигадане", async () => {
    const { mill, arwen, borin, model, goblin } = await openSecretTable();
    const read = (handler: Parameters<typeof call>[0], options: Parameters<typeof call>[3]) => call(handler, mill, arwen.userId, options);
    const file = (assetId: number, name: string) => read(fileRoute.GET as never, { params: { assetId: String(assetId), version: String(model.version), file: name } });
    const change = (handler: unknown, params: Record<string, string>, body?: object, method = "PUT") => read(handler as never, { method, params, body });
    const pairs: [string, () => Promise<HttpReply>, () => Promise<HttpReply>][] = [
      ["спорядження чужого героя", () => read(lootRoute.GET as never, { query: `?memberId=${borin.memberId}` }), () => read(lootRoute.GET as never, { query: `?memberId=${MISSING}` })],
      ["памʼять чужого героя", () => read(explorationRoute.GET as never, { query: `?hero=${borin.memberId}` }), () => read(explorationRoute.GET as never, { query: `?hero=${MISSING}` })],
      ...["0.glb", "1.glb", "thumb.webp"].map((name): [string, () => Promise<HttpReply>, () => Promise<HttpReply>] => [`файл таємної моделі ${name}`, () => file(model.assetId, name), () => file(MISSING, name)]),
      ...["PUT", "DELETE"].map((method): [string, () => Promise<HttpReply>, () => Promise<HttpReply>] => [`дозвіл ${method}`, () => change(grantRoute[method as "PUT"], { assetId: String(model.assetId) }, undefined, method), () => change(grantRoute[method as "PUT"], { assetId: String(MISSING) }, undefined, method)]),
      ["модель істоти", () => change(modelRoute.PUT, { creatureId: String(goblin.creatureId) }, { assetId: null }), () => change(modelRoute.PUT, { creatureId: String(MISSING) }, { assetId: null })],
      ["вигляд істоти", () => change(lookRoute.PUT, { creatureId: String(goblin.creatureId) }, { recipe: null }), () => change(lookRoute.PUT, { creatureId: String(MISSING) }, { recipe: null })],
    ];
    for (const [name, secret, invented] of pairs) {
      const reply = await secret();
      expect(reply, name).toEqual(await invented());
      expect(reply.status, name).toBeGreaterThanOrEqual(400);
    }
  });

  it("ні знімок, ні журнал, ні потік, ні списки не містять таємного, хоча майстер бачить його скрізь", async () => {
    const table = await openSecretTable();
    const { mill, arwen, goblin, ringName, requestId } = table;
    const tab = await openTab(mill, arwen.userId);
    const gmTab = await openTab(mill, mill.gm.id);
    for (const visibility of ["SECRET", "SELF", "GM"] as const) await postRoll(mill, mill.gm.id, buildRoll(SECRET, visibility));
    await postRoll(mill, mill.gm.id, buildRoll("Видимий усім", "PUBLIC"));
    await vi.waitFor(() => expect(tab.listRolls().map(({ label }) => label)).toContain("Видимий усім"), 10_000);
    const late = await openTab(mill, arwen.userId);

    const collect = async (userId: number) => ({
      world: (await call(worldRoute.GET, mill, userId)).text,
      journal: (await readJournal(mill, userId)).text,
      models: (await call(campaignRoute.GET as never, mill, userId)).text,
    });
    const [seen, master] = [await collect(arwen.userId), await collect(mill.gm.id)];
    for (const [name, text] of Object.entries({ ...master, stream: JSON.stringify(gmTab.heard) })) expect(text, `майстер: ${name}`).toContain(SECRET);
    for (const [name, text] of Object.entries({ ...seen, stream: JSON.stringify(tab.heard), late: JSON.stringify(late.heard) })) {
      for (const secret of [SECRET, ringName, `creature:${goblin.creatureId}`]) expect(text, `гравець: ${name}`).not.toContain(secret);
    }
    const world = JSON.parse(seen.world) as { zones: unknown[]; loot: { items: { name: string }[]; requests: { id: number }[] } };
    expect(world.zones).toEqual([]);
    expect(world.loot.items).toMatchObject([{ name: expect.stringContaining("Невідома річ") }]);
    expect(world.loot.requests.map(({ id }) => id)).not.toContain(requestId);
    for (const open of [tab, gmTab, late]) open.close();
  });

  it("таємне закляття з концентрацією чужа вкладка не чує зовсім, а своя — чує", async () => {
    const { mill, arwen, borin } = await createTable();
    const cast = await prepareSecretCast(mill, arwen);
    const [own, other] = [await openTab(mill, arwen.userId), await openTab(mill, borin.userId)];
    const settle = async (label: string) => {
      expect((await postRoll(mill, mill.gm.id, buildRoll(label, "PUBLIC"))).status).toBe(200);
      for (const tab of [own, other]) await vi.waitFor(() => expect(tab.listRolls().map((roll) => roll.label)).toContain(label), 10_000);
      return other.heard.length;
    };
    const before = await settle("до");
    const worldsBefore = own.count("world");
    expect(await cast()).toMatchObject({ ok: true });
    await settle("після");
    expect(await prisma.gameWorldZone.count({ where: { isHidden: true, isConcentration: true } })).toBe(1);
    expect(own.count("world")).toBe(worldsBefore + 1);
    expect(other.heard.slice(before).map(({ event }) => event)).toEqual(["roll"]);
    for (const tab of [own, other]) tab.close();
  });
});
