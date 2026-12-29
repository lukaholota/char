import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
/// Гонки тут — як між двома процесами сервера: черга лише в памʼяті одного, тож захищати мусить база.
vi.mock("@/server/db/game-world-queue", () => ({ createQueue: () => (_sceneId: number, run: () => unknown) => run() }));

import { addMagicItemToPers, deleteMagicItem, stepMagicItemCharges, updateMagicItem } from "@/lib/actions/magic-item-actions";
import { auth } from "@/lib/auth";
import { LOOT_WORLD_LIMIT } from "@/rules/world3d/loot";
import { startCombat } from "@/server/db/game-combat";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { listLootRows, LOOT_ROW_INCLUDE } from "@/server/db/game-world-loot";
import { listBag } from "@/server/db/game-world-loot-items";
import { findHeroPersId, searchLootCatalog } from "@/server/db/game-world-loot-view";
import { insertPersMagicItem } from "@/server/db/magic-items";
import { CHEST, edit, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, FAR, findMagic, findWeapon, HERE, placeLoot, putChest } from "./game-world-table";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const see = async (mill: Mill, userId: number) => (await look(mill, userId)).loot;
const countLoot = () => prisma.gameWorldLoot.count();

describe("T12: здобич у світі", () => {
  it("два однакові мечі — дві речі: кожному свій, третього немає", async () => {
    const { mill, arwen, borin } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    const [first, second] = [await placeLoot(mill, sword), await placeLoot(mill, sword)];
    expect((await see(mill, arwen.userId)).items).toMatchObject([{ id: first, name: "Довгий меч", canTake: true, gm: null }, { id: second, name: "Довгий меч" }]);
    expect(await send(mill, arwen.userId, { kind: "loot-take", actor: arwen.actor, lootId: first, quantity: 1 })).toMatchObject({ ok: true, message: "У спорядженні: Довгий меч" });
    expect(await send(mill, borin.userId, { kind: "loot-take", actor: borin.actor, lootId: first, quantity: 1 })).toMatchObject({ ok: false, reason: "gone", message: "Цієї речі тут уже немає" });
    expect(await send(mill, borin.userId, { kind: "loot-take", actor: borin.actor, lootId: second, quantity: 1 })).toMatchObject({ ok: true });
    expect((await prisma.persWeapon.findMany({ orderBy: { persWeaponId: "asc" }, select: { persId: true, weaponId: true } }))).toEqual([{ persId: arwen.persId, weaponId: sword.id }, { persId: borin.persId, weaponId: sword.id }]);
  });

  it("одночасний підбір рідкісної речі має одного переможця, і налаштування він не дістає", async () => {
    const { mill, arwen, borin } = await createTable();
    const rare = await findMagic({ itemType: "RING" });
    const lootId = await placeLoot(mill, rare);
    const replies = await Promise.all([arwen, borin].map((hero) => send(mill, hero.userId, { kind: "loot-take", actor: hero.actor, lootId, quantity: 1 })));
    expect(replies.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await prisma.persMagicItem.findMany({ select: { magicItemId: true, isAttuned: true, isEquipped: true } })).toEqual([{ magicItemId: rare.id, isAttuned: false, isEquipped: false }]);
    expect(await countLoot()).toBe(0);
  });

  it("той самий commandId після обриву звʼязку не дає другої речі", async () => {
    const { mill, arwen } = await createTable();
    const lootId = await placeLoot(mill, await findMagic({ itemType: "POTION" }), { quantity: 5 });
    const [commandId, take] = [randomUUID(), { kind: "loot-take" as const, actor: arwen.actor, lootId, quantity: 2 }];
    const replies = await Promise.all([send(mill, arwen.userId, take, commandId), send(mill, arwen.userId, take, commandId)]);
    expect(replies[0]).toEqual(replies[1]);
    expect(await send(mill, arwen.userId, take, commandId)).toEqual(replies[0]);
    expect(await prisma.persMagicItem.findMany({ select: { quantity: true } })).toEqual([{ quantity: 2 }]);
    expect((await see(mill, arwen.userId)).items).toMatchObject([{ quantity: 3 }]);
  });

  it("стос зменшується на фактично взяте й доливається в наявний", async () => {
    const { mill, arwen, borin } = await createTable();
    const potion = await findMagic({ itemType: "POTION" });
    await prisma.persMagicItem.create({ data: { persId: arwen.persId, magicItemId: potion.id, quantity: 1 } });
    const lootId = await placeLoot(mill, potion, { quantity: 3 });
    const [one, two] = await Promise.all([arwen, borin].map((hero) => send(mill, hero.userId, { kind: "loot-take", actor: hero.actor, lootId, quantity: 2 })));
    expect([one, two]).toMatchObject([{ ok: true }, { ok: true }]);
    expect([one, two].filter((reply) => reply.message?.includes("Лишилося лише 1"))).toHaveLength(1);
    const rows = await prisma.persMagicItem.findMany({ select: { quantity: true } });
    expect(rows).toHaveLength(2);
    expect(rows.reduce((sum, { quantity }) => sum + quantity, 0)).toBe(4);
    expect(await countLoot()).toBe(0);
  });

  it("скриня: вміст бачить лише той, хто поруч; відкрита вдруге порожня, а без моделі нічого не двоїться", async () => {
    const { mill, arwen, borin } = await createTable();
    await putChest(mill);
    const [first] = [await placeLoot(mill, await findWeapon("LONGSWORD"), { nodeId: CHEST.id }), await placeLoot(mill, await findMagic({ itemType: "RING" }), { nodeId: CHEST.id })];
    expect((await see(mill, arwen.userId)).items).toMatchObject([{ id: first, nodeId: CHEST.id, at: CHEST.at }, {}]);
    await send(mill, mill.gm.id, { kind: "place", actor: borin.actor, goal: [...FAR] });
    expect((await see(mill, borin.userId)).items).toEqual([]);
    expect(await send(mill, borin.userId, { kind: "loot-take", actor: borin.actor, lootId: first, quantity: 1 })).toMatchObject({ ok: false, reason: "gone" });
    expect(await send(mill, arwen.userId, { kind: "loot-take", actor: arwen.actor, lootId: first, quantity: 1 })).toMatchObject({ ok: true });
    expect((await see(mill, arwen.userId)).items).toHaveLength(1);
    const { revision } = await prisma.gameWorldNode.findFirstOrThrow({ where: { nodeId: CHEST.id }, select: { revision: true } });
    const emptied = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(CHEST.id, revision, null)], null);
    if (!emptied.ok) throw new Error(JSON.stringify(emptied));
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, emptied.draftRevision)).toMatchObject({ ok: true });
    expect((await see(mill, arwen.userId)).items).toMatchObject([{ nodeId: null, at: CHEST.at }]);
  });

  it("невпізнане не видає ні назви, ні посилання — ні речі, ні запиту, ні відповіді; згода майстра називає його", async () => {
    const { mill, arwen } = await createTable();
    const ring = await findMagic({ itemType: "RING" });
    const { name } = await prisma.magicItem.findUniqueOrThrow({ where: { magicItemId: ring.id } });
    const lootId = await placeLoot(mill, ring, { isUnidentified: true, look: "jewel" });
    const reply = await send(mill, arwen.userId, { kind: "loot-take", actor: arwen.actor, lootId, quantity: 1 });
    expect(reply).toMatchObject({ ok: true, message: "Чекаємо згоди майстра" });
    const shown = await see(mill, arwen.userId);
    expect(shown).toMatchObject({ items: [{ name: "Невідома річ: прикраса", item: null, charges: null, asksGm: true }], requests: [{ kind: "take", name: "Невідома річ: прикраса", canAccept: false }] });
    expect(JSON.stringify([shown, reply])).not.toContain(name);
    const [request] = (await see(mill, mill.gm.id)).requests;
    expect(request).toMatchObject({ name, toName: "Арвен", canAccept: true });
    expect(await send(mill, arwen.userId, { kind: "loot-answer", requestId: request.id, isAccepted: true })).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await prisma.persMagicItem.count()).toBe(0);
    expect(await send(mill, mill.gm.id, { kind: "loot-answer", requestId: request.id, isAccepted: true })).toMatchObject({ ok: true });
    expect(await prisma.persMagicItem.count({ where: { persId: arwen.persId, magicItemId: ring.id } })).toBe(1);
    expect(await see(mill, arwen.userId)).toEqual({ items: [], requests: [] });
  });

  it.each(["bundle", "potion"] as const)("вигляд «%s» невпізнаної речі не видає гравцеві ні форми, ні англійської назви; майстер бачить справжню", async (disguise) => {
    const { mill, arwen } = await createTable();
    const sword = await findMagic({ itemType: "WEAPON", engName: { contains: " Sword" } });
    const { engName, name } = await prisma.magicItem.findUniqueOrThrow({ where: { magicItemId: sword.id } });
    await placeLoot(mill, sword, { isUnidentified: true, look: disguise });
    const shown = await see(mill, arwen.userId);
    expect(shown.items).toMatchObject([{ shape: "bag", look: disguise }]);
    for (const secret of [name, engName, "LONGSWORD", "sword", "itemType", "engName"]) expect(JSON.stringify(shown)).not.toContain(secret);
    const master = await see(mill, mill.gm.id);
    expect(master.items).toMatchObject([{ shape: "sword", name }]);
    expect(JSON.stringify(master)).not.toMatch(/"(engName|itemType|baseWeapon|base)":/);
  });

  it("впізнана річ зі зміненим виглядом лежить так, як вирішив майстер", async () => {
    const { mill, arwen } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    await placeLoot(mill, sword, { look: "weapon" });
    await placeLoot(mill, sword, { look: "scroll" });
    expect((await see(mill, arwen.userId)).items.map(({ shape }) => shape)).toEqual(["sword", "scroll"]);
  });

  it("рядок сцени й рядок однієї речі однакові до поля, а власна річ майстра має загальну форму", async () => {
    const { mill } = await createTable();
    const [longsword, plate] = [await findWeapon("LONGSWORD"), await prisma.armor.findFirstOrThrow({ where: { name: "PLATE", ruleset: "RULES_2014" } })];
    const createItem = async (order: number, itemType: "WEAPON" | "ARMOR", base: object) => {
      const { magicItemId: id } = await prisma.magicItem.create({ data: { magicItemId: 990_000 + order, name: `Річ майстра ${order}`, engName: `homebrew:${order}`, itemType, rarity: "RARE", description: "Опис", ...base } });
      return { kind: "magic" as const, id };
    };
    const own = await createItem(1, "WEAPON", {});
    await prisma.homebrewEntry.create({ data: { kind: "ITEM", name: "Річ майстра 1", authorUserId: mill.gm.id, magicItemId: own.id } });
    const greataxe = await prisma.weapon.findFirstOrThrow({ where: { name: "GREATAXE", ruleset: "RULES_2014" } });
    const items = [longsword, { kind: "armor" as const, id: plate.armorId }, await createItem(2, "WEAPON", { baseWeaponId: greataxe.weaponId }), await createItem(3, "ARMOR", { baseArmorId: plate.armorId }), own];
    for (const item of items) await placeLoot(mill, item, { look: item === items[1] || item === items[3] ? "armor" : "weapon" });
    const single = await prisma.gameWorldLoot.findMany({ include: LOOT_ROW_INCLUDE, orderBy: { id: "asc" } });
    expect(await listLootRows(single[0].worldId)).toEqual(single);
    expect((await see(mill, mill.gm.id)).items.map(({ shape }) => shape)).toEqual(["sword", "plate", "greataxe", "plate", "sword"]);
  });

  it("приховане, призначене іншому, далеке, чужий хід і чужа редакція — відмова без сліду", async () => {
    const { mill, arwen, borin } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    const take = (lootId: number, hero = arwen, userId = hero.userId) => send(mill, userId, { kind: "loot-take", actor: hero.actor, lootId, quantity: 1 });
    const hidden = await placeLoot(mill, sword, { isHidden: true });
    expect((await see(mill, arwen.userId)).items).toEqual([]);
    expect(await take(hidden)).toMatchObject({ ok: false, reason: "gone" });
    expect(await take(await placeLoot(mill, sword, { allowed: [borin.memberId] }))).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await take(await placeLoot(mill, sword, { at: [...FAR] }))).toMatchObject({ ok: false, reason: "too_far" });
    expect(await take(await placeLoot(mill, await findWeapon("LONGSWORD", "RULES_2024")))).toMatchObject({ ok: false, reason: "invalid", message: expect.stringContaining("іншої редакції") });
    const plain = await placeLoot(mill, sword);
    expect(await take(plain, borin, arwen.userId)).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await send(mill, arwen.userId, { kind: "loot-place", at: [...HERE], nodeId: null, item: sword, look: "weapon", chargesLeft: null, quantity: 1, disguise: "", isHidden: false, isUnidentified: false, needsApproval: false, allowed: [] })).toMatchObject({ ok: false, reason: "forbidden" });
    await startCombat(mill.sessionId, mill.gm.id);
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatRound: 1, combatCurrentCombatantId: (await prisma.gameCombatant.findFirstOrThrow({ where: { persId: borin.persId } })).id } });
    expect(await take(plain)).toMatchObject({ ok: false, reason: "out_of_turn" });
    expect(await take(plain, borin)).toMatchObject({ ok: true });
    expect(await prisma.persWeapon.findMany({ select: { persId: true } })).toEqual([{ persId: borin.persId }]);
  });

  it("повна сцена схованок майстра не видає себе відмовою, а покладене героями має межу", async () => {
    const { mill, arwen } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    const { id, state, ...stash } = await prisma.gameWorldLoot.findUniqueOrThrow({ where: { id: await placeLoot(mill, sword, { isHidden: true }) } });
    expect([id > 0, state]).toEqual([true, null]);
    await prisma.gameWorldLoot.createMany({ data: Array.from({ length: LOOT_WORLD_LIMIT }, () => stash) });
    const drop = async () => {
      const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: sword.id } });
      return send(mill, arwen.userId, { kind: "loot-drop", actor: arwen.actor, item: { kind: "weapon", id: persWeaponId }, quantity: 1, nodeId: null });
    };
    expect(await drop()).toMatchObject({ ok: true });
    await prisma.gameWorldLoot.updateMany({ where: { worldId: stash.worldId }, data: { isHidden: false, isPlaced: false } });
    expect(await drop()).toMatchObject({ ok: false, reason: "invalid", message: "У сцені вже забагато речей" });
  });
});

describe("T12: речі героя", () => {
  it("меч із поправками й зарядами лежить на землі й повертається таким самим, без налаштування", async () => {
    const { mill, arwen, borin } = await createTable();
    const item = await findMagic({ itemType: "WEAPON" });
    const { persMagicItemId, persWeaponId } = await prisma.$transaction((tx) => insertPersMagicItem(tx, arwen.persId, { magicItemId: item.id, quantity: 1, charges: { chargesMax: 7, chargesCurrent: 2 } }));
    await prisma.persWeapon.update({ where: { persWeaponId: persWeaponId! }, data: { overrideName: "Жало", customDamageDice: "2d4", extraDamage: [{ dice: "1d6", type: "FIRE" }], isOffHand: true } });
    await prisma.persMagicItem.update({ where: { persMagicItemId }, data: { isAttuned: true, isEquipped: true } });
    expect(await listBag(arwen.persId)).toMatchObject([{ item: { kind: "magic", id: persMagicItemId }, note: "налаштовано" }]);
    expect(await send(mill, arwen.userId, { kind: "loot-drop", actor: arwen.actor, item: { kind: "weapon", id: persWeaponId! }, quantity: 1, nodeId: null })).toMatchObject({ ok: false, message: expect.stringContaining("чарівного предмета") });
    expect(await send(mill, arwen.userId, { kind: "loot-drop", actor: arwen.actor, item: { kind: "magic", id: persMagicItemId }, quantity: 1, nodeId: null })).toMatchObject({ ok: true });
    expect([await listBag(arwen.persId), await prisma.persWeapon.count()]).toEqual([[], 0]);
    const [lying] = (await see(mill, borin.userId)).items;
    expect(lying).toMatchObject({ at: [HERE[0], expect.any(Number), HERE[2]], charges: { current: 2, max: 7 }, look: "weapon" });
    expect(await send(mill, borin.userId, { kind: "loot-take", actor: borin.actor, lootId: lying.id, quantity: 1 })).toMatchObject({ ok: true });
    expect(await prisma.persMagicItem.findFirstOrThrow({ include: { weapon: true } })).toMatchObject({ persId: borin.persId, isAttuned: false, isEquipped: false, chargesMax: 7, chargesCurrent: 2, weapon: { persId: borin.persId, overrideName: "Жало", customDamageDice: "2d4", extraDamage: [{ dice: "1d6", type: "FIRE" }], isOffHand: false } });
  });

  it("передача чекає на одержувача; чужого не віддати й не прийняти; доти річ у того, хто дає", async () => {
    const { mill, arwen, borin } = await createTable();
    const weaponId = (await findWeapon("LONGSWORD")).id;
    const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId } });
    const give = { kind: "loot-give" as const, actor: arwen.actor, item: { kind: "weapon" as const, id: persWeaponId }, quantity: 1, toMemberId: borin.memberId };
    expect(await send(mill, borin.userId, give)).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await send(mill, borin.userId, { ...give, actor: borin.actor, toMemberId: arwen.memberId })).toMatchObject({ ok: false, reason: "gone" });
    expect(await send(mill, arwen.userId, give)).toMatchObject({ ok: true, message: "Борін: чекаємо згоди" });
    expect(await prisma.persWeapon.count({ where: { persId: arwen.persId } })).toBe(1);
    const [request] = (await see(mill, borin.userId)).requests;
    expect(request).toMatchObject({ kind: "give", name: "Довгий меч", fromName: "Арвен", toName: "Борін", canAccept: true });
    expect(await send(mill, arwen.userId, { kind: "loot-answer", requestId: request.id, isAccepted: true })).toMatchObject({ ok: false, reason: "forbidden" });
    const replies = await Promise.all([1, 2].map(() => send(mill, borin.userId, { kind: "loot-answer", requestId: request.id, isAccepted: true })));
    expect(replies.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(await prisma.persWeapon.findMany({ select: { persId: true } })).toEqual([{ persId: borin.persId }]);
  });

  it("поки одержувач думав, річ зникла з листа: згода нічого не створює, запит закрито", async () => {
    const { mill, arwen, borin } = await createTable();
    const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: (await findWeapon("LONGSWORD")).id } });
    await send(mill, arwen.userId, { kind: "loot-give", actor: arwen.actor, item: { kind: "weapon", id: persWeaponId }, quantity: 1, toMemberId: borin.memberId });
    const [request] = (await see(mill, borin.userId)).requests;
    await prisma.persWeapon.delete({ where: { persWeaponId } });
    expect(await send(mill, borin.userId, { kind: "loot-answer", requestId: request.id, isAccepted: true })).toMatchObject({ ok: true, message: expect.stringContaining("вже немає") });
    expect([await prisma.persWeapon.count(), (await see(mill, borin.userId)).requests]).toEqual([0, []]);
  });

  it("річ із вливанням не покласти: відмова посеред запису лишає все на листі", async () => {
    const { mill, arwen } = await createTable();
    const infusion = await prisma.infusion.findFirstOrThrow();
    const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: (await findWeapon("LONGSWORD")).id } });
    await prisma.persInfusion.create({ data: { persId: arwen.persId, infusionId: infusion.infusionId, persWeaponId } });
    expect(await send(mill, arwen.userId, { kind: "loot-drop", actor: arwen.actor, item: { kind: "weapon", id: persWeaponId }, quantity: 1, nodeId: null })).toMatchObject({ ok: false, message: expect.stringContaining("вливання") });
    expect([await prisma.persWeapon.count(), await prisma.persInfusion.count(), await countLoot()]).toEqual([1, 1, 0]);
  });
});

describe("T12: рідкісна річ від підбору до заміни", () => {
  /// Лист відкриває її власник, тож дії листа йдуть від його імені.
  const openSheetOf = async (userId: number) => {
    const { email } = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    vi.mocked(auth).mockResolvedValue({ user: { email } } as never);
  };
  const listItems = () => prisma.persMagicItem.findMany({ orderBy: { persMagicItemId: "asc" }, select: { persMagicItemId: true, persId: true, magicItemId: true, quantity: true, isAttuned: true, chargesMax: true, chargesCurrent: true } });

  it("один переможець; його примірник тримає власника, налаштування й заряд; замінений з листа не двоїться", async () => {
    const { mill, arwen, borin } = await createTable();
    const ring = await findMagic({ engName: "Ring of the Ram" });
    const lootId = await placeLoot(mill, ring, { chargesLeft: 2 });
    const take = (hero: typeof arwen) => send(mill, hero.userId, { kind: "loot-take", actor: hero.actor, lootId, quantity: 1 });
    const replies = await Promise.all([take(arwen), take(borin)]);
    const [winner, loser] = replies[0].ok ? [arwen, borin] : [borin, arwen];
    expect(replies.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(replies.find(({ ok }) => !ok)).toMatchObject({ reason: "gone" });

    const [{ persMagicItemId: id }] = await listItems();
    await openSheetOf(loser.userId);
    expect(await updateMagicItem(id, { isAttuned: true })).toMatchObject({ success: false });
    await openSheetOf(winner.userId);
    expect(await updateMagicItem(id, { isAttuned: true })).toMatchObject({ success: true });
    expect(await stepMagicItemCharges(id, -1)).toEqual({ success: true });
    for (const hero of [winner, loser]) expect(await take(hero)).toMatchObject({ ok: false, reason: "gone" });
    expect(await listItems()).toEqual([{ persMagicItemId: id, persId: winner.persId, magicItemId: ring.id, quantity: 1, isAttuned: true, chargesMax: 3, chargesCurrent: 1 }]);
    expect([await listBag(winner.persId), await listBag(loser.persId)]).toMatchObject([[{ item: { kind: "magic", id }, note: "налаштовано" }], []]);

    const give = (itemId: number) => send(mill, winner.userId, { kind: "loot-give", actor: winner.actor, item: { kind: "magic", id: itemId }, quantity: 1, toMemberId: loser.memberId });
    expect(await give(id)).toMatchObject({ ok: true });
    const [request] = (await see(mill, loser.userId)).requests;
    expect(await deleteMagicItem(id)).toEqual({ success: true });
    expect(await addMagicItemToPers({ persId: winner.persId, magicItemId: ring.id })).toEqual({ success: true });
    const replaced = await listItems();
    expect(replaced).toMatchObject([{ persId: winner.persId, magicItemId: ring.id, isAttuned: false }]);
    expect(replaced[0].persMagicItemId).not.toBe(id);

    expect(await send(mill, loser.userId, { kind: "loot-answer", requestId: request.id, isAccepted: true })).toMatchObject({ ok: true, message: expect.stringContaining("вже немає") });
    const drop = (itemId: number) => send(mill, winner.userId, { kind: "loot-drop", actor: winner.actor, item: { kind: "magic", id: itemId }, quantity: 1, nodeId: null });
    expect([await drop(id), await give(id)]).toMatchObject([{ ok: false, reason: "gone" }, { ok: false, reason: "gone" }]);
    expect(await listBag(winner.persId)).toMatchObject([{ item: { kind: "magic", id: replaced[0].persMagicItemId }, quantity: 1, note: null }]);
    expect(await see(mill, winner.userId)).toEqual({ items: [], requests: [] });
    expect(await listItems()).toEqual(replaced);

    expect(await drop(replaced[0].persMagicItemId)).toMatchObject({ ok: true });
    expect([await listItems(), (await see(mill, loser.userId)).items]).toMatchObject([[], [{ quantity: 1, charges: { current: 3, max: 3 } }]]);
  });
});

describe("T12: майстер", () => {
  it("шукає в каталозі редакцій партії, міняє умови й прибирає", async () => {
    const { mill, arwen, borin } = await createTable();
    const offers = await searchLootCatalog(mill.sessionId, "довгий меч");
    expect(offers[0]).toMatchObject({ item: await findWeapon("LONGSWORD"), name: "Довгий меч", look: "weapon", chargesMax: null });
    expect(offers.every(({ ruleset }) => ruleset === "RULES_2014")).toBe(true);
    const lootId = await placeLoot(mill, offers[0].item, { isHidden: true });
    expect(await send(mill, arwen.userId, { kind: "loot-change", lootId, change: { isHidden: false } })).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await send(mill, mill.gm.id, { kind: "loot-change", lootId, change: { isHidden: false, needsApproval: true } })).toMatchObject({ ok: true });
    expect((await see(mill, borin.userId)).items).toMatchObject([{ id: lootId, asksGm: true }]);
    expect(await send(mill, mill.gm.id, { kind: "loot-remove", lootId })).toMatchObject({ ok: true });
    expect(await countLoot()).toBe(0);
  });

  it("із пошуку зникли тільки рядки, що речами не є; решту каталогу видно з формою", async () => {
    const { mill } = await createTable();
    expect((await searchLootCatalog(mill.sessionId, "беззбройн")).filter(({ item }) => item.kind !== "magic")).toEqual([]);
    const [hidden] = await prisma.weapon.findMany({ where: { name: "UNARMED_STRIKE", ruleset: "RULES_2014" } });
    expect(hidden).toBeDefined();
    const net = await prisma.weapon.findFirstOrThrow({ where: { name: "NET", ruleset: "RULES_2014" } });
    expect((await searchLootCatalog(mill.sessionId, "сіт")).find(({ item }) => item.kind === "weapon" && item.id === net.weaponId)).toMatchObject({ shape: "bag" });
    expect((await searchLootCatalog(mill.sessionId, "довгий меч"))[0]).toMatchObject({ shape: "sword" });
  });

  it("чужого спорядження гравець не відкриє", async () => {
    const { mill, arwen, borin } = await createTable();
    expect(await findHeroPersId(mill.sessionId, borin.memberId, { userId: arwen.userId, isGm: false })).toBeNull();
    expect(await findHeroPersId(mill.sessionId, borin.memberId, { userId: mill.gm.id, isGm: true })).toBe(borin.persId);
  });

  it("копія кампанії несе розкладене майстром, а не покладене героями; усі таблиці світу враховано", async () => {
    const { mill, arwen, borin } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    await placeLoot(mill, sword, { quantity: 2, allowed: [borin.memberId], disguise: "Клинок", isUnidentified: true, isHidden: true });
    const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: sword.id } });
    await send(mill, arwen.userId, { kind: "loot-drop", actor: arwen.actor, item: { kind: "weapon", id: persWeaponId }, quantity: 1, nodeId: null });
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const { id: _id, worldId: _world, createdAt: _created, ...original } = await prisma.gameWorldLoot.findFirstOrThrow({ where: { isPlaced: true, world: { scene: { sessionId: mill.sessionId } } } });
    expect(await prisma.gameWorldLoot.findMany({ where: { world: { scene: { sessionId: copied.value.id } } } })).toEqual([expect.objectContaining({ ...original, allowedMemberIds: [], needsApproval: true })]);

    const COPIED = ["game_world_actor", "game_world_loot", "game_world_node", "game_world_save", "game_world_version"];
    /// Стан гри, а не сцени: game_world_zone — закляття, які хтось тримає просто зараз, а заклиначів у копії немає.
    const PLAY = ["game_world_exploration", "game_world_loot_request", "game_world_receipt", "game_world_zone"];
    const tables = await prisma.$queryRaw<{ table_name: string }[]>`SELECT DISTINCT table_name::text FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'world_id' AND table_name <> 'game_world'`;
    expect(tables.map((table) => table.table_name).sort()).toEqual([...COPIED, ...PLAY].sort());
  });
});
