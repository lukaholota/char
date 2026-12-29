import { prisma } from "@/lib/prisma";
import { findItemChargeRules } from "@/rules/magic-item-charge-text";
import { isStackableMagicItem } from "@/rules/magic-item-quantity";
import { findActorBody } from "@/rules/world3d/actor-body";
import { canTouchThing } from "@/rules/world3d/combat/touch";
import { asksGmForLoot, describeDisguise, describeLootName, findLootSpot, findLyingAt, isLootAllowed, isLootHolder, isLootLook, LOOT_WORLD_LIMIT, toLootThing, type LootItemRef } from "@/rules/world3d/loot";
import type { LootSource } from "@/rules/world3d/loot-shapes";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { WorldActor } from "@/server/db/game-world-actors";
import { toJson } from "@/server/db/game-world-documents";
import { findBagSource, isItemOfPersRuleset, putIntoBag, takeOutOfBag, toMagicSource, translateArmor, translateWeapon, type LootState } from "@/server/db/game-world-loot-items";
import { findActor, isInTurn, PlanRefusal, refuse, refuseIdle, toColumns, type Plan, type Planned, type PlanResult, type Refusal, type Scene, type Transaction } from "@/server/db/game-world-scene";
import { canCommandActor } from "@/server/db/game-worlds";

type LootCommand<Kind extends WorldCommand["kind"]> = Extract<WorldCommand, { kind: Kind }>;
type Hero = { actor: WorldActor; memberId: number; persId: number };
export type LootSpot = { at: Vec3Mm; nodeId: string | null };

export const LOOT_ROW_INCLUDE = { magicItem: { select: { name: true, engName: true, itemType: true, ruleset: true, baseWeapon: { select: { name: true } }, baseArmor: { select: { name: true } }, homebrewEntry: { select: { homebrewEntryId: true } } } }, weapon: { select: { name: true } }, armor: { select: { name: true } } } as const;
const findLootRow = (db: Transaction | typeof prisma, worldId: number, id: number) => db.gameWorldLoot.findFirst({ where: { id, worldId }, include: LOOT_ROW_INCLUDE });
export type LootRow = NonNullable<Awaited<ReturnType<typeof findLootRow>>>;
type LootNames = Pick<LootRow, "id" | "magicItem" | "weapon" | "armor">;

/// Ті самі рядки, що й LOOT_ROW_INCLUDE, але назви каталогу — одним запитом на всю сцену.
export async function listLootRows(worldId: number): Promise<LootRow[]> {
  const [rows, names] = await Promise.all([
    prisma.gameWorldLoot.findMany({ where: { worldId }, orderBy: { id: "asc" } }),
    prisma.$queryRaw<LootNames[]>`
      SELECT l.loot_id AS id,
        CASE WHEN m.magic_item_id IS NOT NULL THEN jsonb_build_object('name', m.name, 'engName', m.eng_name, 'itemType', m.item_type, 'ruleset', m.ruleset,
          'baseWeapon', CASE WHEN bw.weapon_id IS NOT NULL THEN jsonb_build_object('name', bw.name) END, 'baseArmor', CASE WHEN ba.armor_id IS NOT NULL THEN jsonb_build_object('name', ba.name) END,
          'homebrewEntry', CASE WHEN h.homebrew_entry_id IS NOT NULL THEN jsonb_build_object('homebrewEntryId', h.homebrew_entry_id) END) END AS "magicItem",
        CASE WHEN w.weapon_id IS NOT NULL THEN jsonb_build_object('name', w.name) END AS weapon,
        CASE WHEN a.armor_id IS NOT NULL THEN jsonb_build_object('name', a.name) END AS armor
      FROM game_world_loot l
      LEFT JOIN magic_item m USING (magic_item_id)
      LEFT JOIN weapon bw ON bw.weapon_id = m.base_weapon_id
      LEFT JOIN armor ba ON ba.armor_id = m.base_armor_id
      LEFT JOIN homebrew_entry h ON h.magic_item_id = m.magic_item_id
      LEFT JOIN weapon w ON w.weapon_id = l.weapon_id
      LEFT JOIN armor a ON a.armor_id = l.armor_id
      WHERE l.world_id = ${worldId}`,
  ]);
  const named = new Map(names.map((name) => [name.id, name]));
  /// Рядок без назви покладено чи забрано саме між двома запитами: сигнал про це вже в дорозі.
  return rows.flatMap((row) => (named.has(row.id) ? [{ ...row, ...named.get(row.id)! }] : []));
}

const SAME_SPOT_LIMIT = 20;
const TAKEN = "Цієї речі тут уже немає";
const OTHER_EDITION = "Річ з іншої редакції правил — на лист цього героя вона не ляже";

export const readLootLook = ({ look }: Pick<LootRow, "look">) => (isLootLook(look) ? look : "bundle");
export const readLootItem = ({ magicItemId, weaponId, armorId }: LootRow): LootItemRef =>
  magicItemId !== null ? { kind: "magic", id: magicItemId } : weaponId !== null ? { kind: "weapon", id: weaponId } : { kind: "armor", id: armorId ?? 0 };
export function findLootTrueName({ magicItem, weapon, armor, state }: LootRow): string {
  const own = state as LootState | null;
  return magicItem?.name ?? (weapon ? own?.weapon?.overrideName || translateWeapon(weapon.name) : own?.armor?.overrideName || translateArmor(armor?.name ?? "Річ"));
}
/// Рядок із назвою каталогу для вигляду речі; у відповідь гравцеві він не йде.
export const toLootSource = ({ magicItem, weapon, armor }: Pick<LootRow, "magicItem" | "weapon" | "armor">): LootSource =>
  magicItem ? toMagicSource(magicItem) : weapon ? { kind: "weapon", name: weapon.name } : { kind: "armor", name: armor?.name ?? "" };
/// Під цією назвою річ знає гравець, поки її не впізнано.
export const findLootShownName = (row: LootRow) => (row.isUnidentified ? describeDisguise(row.disguiseName, readLootLook(row)) : findLootTrueName(row));

const toItemColumns = ({ kind, id }: LootItemRef) => ({ magicItemId: kind === "magic" ? id : null, weaponId: kind === "weapon" ? id : null, armorId: kind === "armor" ? id : null });

export async function planPlaceLoot(scene: Scene, command: LootCommand<"loot-place">): Promise<Planned> {
  const { item, nodeId, look, quantity, chargesLeft, isHidden, isUnidentified, needsApproval, allowed, disguise } = command;
  if (!scene.viewer.isGm) return refuse("forbidden");
  const holder = nodeId === null ? null : findHolder(scene, nodeId);
  if (nodeId !== null && !holder) return refuse("gone", "Цієї скрині вже немає у світі");
  const source = await findCatalogItem(item);
  if (!source) return refuse("gone", "Такого предмета в каталозі немає");
  if (!source.isStackable && quantity > SAME_SPOT_LIMIT) return refuse("invalid", `За раз можна покласти до ${SAME_SPOT_LIMIT} таких речей`);
  if ((await prisma.gameWorldLoot.count({ where: { worldId: scene.world.id } })) >= LOOT_WORLD_LIMIT) return refuse("invalid", `У сцені вже ${LOOT_WORLD_LIMIT} речей — приберіть зайві`);
  const charges = source.chargesMax === null ? {} : { chargesMax: source.chargesMax, chargesCurrent: Math.min(chargesLeft ?? source.chargesMax, source.chargesMax) };
  return {
    isHidden,
    apply: async (tx) => {
      await tx.gameWorldLoot.create({ data: { worldId: scene.world.id, ...toColumns(holder?.at ?? command.at), nodeId, ...toItemColumns(item), quantity, ...charges, look, disguiseName: disguise || null, isUnidentified, isHidden, needsApproval, allowedMemberIds: allowed, isPlaced: true } });
    },
  };
}

async function findCatalogItem({ kind, id }: LootItemRef): Promise<{ isStackable: boolean; chargesMax: number | null } | null> {
  if (kind === "magic") {
    const item = await prisma.magicItem.findFirst({ where: { magicItemId: id, OR: [{ homebrewEntry: null }, { homebrewEntry: { deletedAt: null } }] }, select: { itemType: true, description: true } });
    return item && { isStackable: isStackableMagicItem(item), chargesMax: findItemChargeRules(item.description).chargesMax };
  }
  const count = kind === "weapon" ? await prisma.weapon.count({ where: { weaponId: id, name: { not: "UNARMED_STRIKE" } } }) : await prisma.armor.count({ where: { armorId: id } });
  return count ? { isStackable: false, chargesMax: null } : null;
}

const findHolder = ({ document }: Scene, nodeId: string) => {
  const node = document.nodes.find(({ id }) => id === nodeId);
  return isLootHolder(node) ? node : null;
};

export async function planChangeLoot(scene: Scene, { lootId, change }: LootCommand<"loot-change">): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const row = await findLootRow(prisma, scene.world.id, lootId);
  if (!row) return refuse("gone", TAKEN);
  const { allowed, disguise, ...terms } = change;
  return {
    isHidden: row.isHidden && change.isHidden !== false,
    apply: async (tx) => {
      const { count } = await tx.gameWorldLoot.updateMany({ where: { id: lootId }, data: { ...terms, ...(allowed ? { allowedMemberIds: allowed } : {}), ...(disguise === undefined ? {} : { disguiseName: disguise || null }) } });
      if (!count) throw new PlanRefusal("gone", TAKEN);
    },
  };
}

export async function planRemoveLoot(scene: Scene, lootId: number): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const row = await findLootRow(prisma, scene.world.id, lootId);
  if (!row) return refuse("gone", TAKEN);
  return { isHidden: row.isHidden, apply: async (tx) => void (await tx.gameWorldLoot.deleteMany({ where: { id: lootId } })) };
}

/// Перевірка, спільна для всіх дій рукою: свій герой у сцені, при тямі, у бою — на своєму ході. Майстер діє за будь-кого.
function findHand(scene: Scene, ref: LootCommand<"loot-take">["actor"]): Hero | Refusal {
  const actor = findActor(scene, ref);
  const persId = actor?.row.member?.persId;
  if (!actor || !persId) return refuse("gone");
  if (!canCommandActor(actor, scene.viewer)) return refuse("forbidden");
  if (!scene.viewer.isGm && scene.combat && !isInTurn(scene, actor)) return refuse("out_of_turn");
  return refuseIdle(scene, actor) ?? { actor, memberId: ref.memberId, persId };
}

const canReach = ({ space, document }: Pick<Scene, "space" | "document">, { at, size }: WorldActor, spot: LootSpot) => canTouchThing(space, document.nodes, toLootThing("hand", "", spot), at, findActorBody(size));

export type LootScene = Pick<Scene, "viewer" | "space" | "document" | "whole" | "seesAt"> & { actors: readonly WorldActor[] };
/// Єдине правило «глядач знає про цю річ і бачить її ось тут»: за ним і показуємо, і відповідаємо. Вміст скрині знає лише той, хто до неї дотягнеться.
export function createLootSight(scene: LootScene): (row: LootRow) => LootSpot | null {
  const { viewer, document, space, whole, actors, seesAt } = scene;
  const everyNode = [...whole.nodes, ...whole.hidden];
  let unseen: WorldSpace | undefined;
  const loadUnseen = () => (unseen ??= buildUnseenSpace(everyNode, document.nodes));
  const settle = (spot: LootSpot): LootSpot | null => {
    const at = spot.nodeId === null ? findLyingAt(spot.at, space, loadUnseen) : spot.at;
    return at && { ...spot, at };
  };
  const isSeen = ({ at, nodeId }: LootSpot) => (nodeId === null
    ? seesAt({ ownerUserId: null, size: "TINY" }, at)
    : actors.some((actor) => actor.ref.kind === "hero" && actor.ownerUserId === viewer.userId && canReach(scene, actor, { at, nodeId })));
  return (row) => {
    const placed = findLootSpot({ at: [row.xMm, row.yMm, row.zMm], nodeId: row.nodeId }, everyNode, document.nodes);
    const spot = placed && settle(placed);
    if (viewer.isGm) return spot ?? placed;
    return spot && !row.isHidden && isSeen(spot) ? spot : null;
  };
}

function buildUnseenSpace(nodes: readonly WorldNode[], shown: readonly WorldNode[]): WorldSpace {
  const known = new Set(shown.map(({ id }) => id));
  return buildWorldSpace(nodes.filter(({ id }) => !known.has(id)));
}

export async function planTakeLoot(scene: Scene, { actor, lootId, quantity }: LootCommand<"loot-take">): Promise<Planned> {
  const hero = findHand(scene, actor);
  if ("reason" in hero) return hero;
  const row = await findLootRow(prisma, scene.world.id, lootId);
  const { isGm } = scene.viewer;
  const spot = row && createLootSight(scene)(row);
  if (!row || !spot) return refuse("gone", TAKEN);
  if (!isGm && !isLootAllowed(row, hero.memberId)) return refuse("forbidden", "Майстер лишив це для інших");
  if (!isGm && !canReach(scene, hero.actor, spot)) return refuse("too_far");
  if (!(await isItemOfPersRuleset(hero.persId, readLootItem(row)))) return refuse("invalid", OTHER_EDITION);
  if (!isGm && asksGmForLoot(row)) return planLootRequest(scene, hero, lootId, quantity);
  return { isHidden: row.isHidden, apply: (tx) => moveLootToBag(tx, scene, lootId, hero, quantity) };
}

const planLootRequest = (scene: Scene, { memberId }: Hero, lootId: number, quantity: number): Plan => ({
  apply: async (tx) => {
    if (!(await lockLoot(tx, scene, lootId))) throw new PlanRefusal("gone", TAKEN);
    await tx.gameWorldLootRequest.upsert({ where: { lootId_toMemberId: { lootId, toMemberId: memberId } }, create: { worldId: scene.world.id, lootId, toMemberId: memberId, quantity }, update: { quantity } });
    return { message: "Чекаємо згоди майстра" };
  },
});

async function lockLoot(tx: Transaction, { world }: Scene, id: number): Promise<LootRow | null> {
  await tx.$queryRaw`SELECT loot_id FROM game_world_loot WHERE loot_id = ${id} FOR UPDATE`;
  return findLootRow(tx, world.id, id);
}

/// Стос зменшується рівно на те, що лягло на лист; останній забирає й сам рядок.
async function moveLootToBag(tx: Transaction, scene: Scene, lootId: number, { persId, memberId }: Pick<Hero, "persId" | "memberId">, asked: number): Promise<PlanResult> {
  const row = await lockLoot(tx, scene, lootId);
  if (!row) throw new PlanRefusal("gone", TAKEN);
  const quantity = Math.min(asked, row.quantity);
  await putIntoBag(tx, persId, { item: readLootItem(row), chargesMax: row.chargesMax, chargesCurrent: row.chargesCurrent, state: row.state as LootState | null }, quantity);
  /// Річ із листа вже названо: решту стосу ховати під вигаданою назвою нема сенсу.
  if (quantity < row.quantity) await tx.gameWorldLoot.update({ where: { id: lootId }, data: { quantity: { decrement: quantity }, isUnidentified: false } });
  else await tx.gameWorldLoot.delete({ where: { id: lootId } });
  await tx.gameWorldLootRequest.deleteMany({ where: { lootId, toMemberId: memberId } });
  const name = describeLootName(findLootTrueName(row), quantity);
  return { message: quantity < asked ? `У спорядженні: ${name}. Лишилося лише ${quantity}` : `У спорядженні: ${name}` };
}

export async function planDropLoot(scene: Scene, { actor, item, quantity, nodeId }: LootCommand<"loot-drop">): Promise<Planned> {
  const hero = findHand(scene, actor);
  if ("reason" in hero) return hero;
  const holder = nodeId === null ? null : findHolder(scene, nodeId);
  if (nodeId !== null && !holder) return refuse("gone", "Цієї скрині вже немає у світі");
  if (holder && !scene.viewer.isGm && !canReach(scene, hero.actor, { at: holder.at, nodeId: holder.id })) return refuse("too_far");
  /// Гравцеві рахуємо лише покладене героями: загальна межа видала б, що десь лежить приховане майстром.
  const counted = scene.viewer.isGm ? {} : { isPlaced: false, isHidden: false };
  if ((await prisma.gameWorldLoot.count({ where: { worldId: scene.world.id, ...counted } })) >= LOOT_WORLD_LIMIT) return refuse("invalid", "У сцені вже забагато речей");
  return {
    isHidden: hero.actor.isHidden,
    apply: async (tx) => {
      const goods = await takeOutOfBag(tx, hero.persId, item, quantity);
      await tx.gameWorldLoot.create({ data: { worldId: scene.world.id, ...toColumns(holder?.at ?? hero.actor.at), nodeId, ...toItemColumns(goods.item), quantity: goods.quantity, chargesMax: goods.chargesMax, chargesCurrent: goods.chargesCurrent, look: goods.look, ...(goods.state ? { state: toJson(goods.state) } : {}) } });
      await dropStaleOffers(tx, hero.memberId, item);
      return { message: `Покладено: ${describeLootName(goods.name, goods.quantity)}` };
    },
  };
}

/// Пропозиція, під якою вже немає речі, лише заважала б.
const dropStaleOffers = (tx: Transaction, fromMemberId: number, { kind, id }: LootItemRef) =>
  tx.gameWorldLootRequest.deleteMany({ where: { fromMemberId, itemKind: kind, itemId: id } });

export async function planGiveLoot(scene: Scene, { actor, item, quantity, toMemberId }: LootCommand<"loot-give">): Promise<Planned> {
  const giver = findHand(scene, actor);
  if ("reason" in giver) return giver;
  const recipient = findActor(scene, { kind: "hero", memberId: toMemberId });
  const persId = recipient?.row.member?.persId;
  if (!recipient || !persId || toMemberId === giver.memberId) return refuse("gone", "Цього героя тут немає");
  if (!scene.viewer.isGm && !canReach(scene, giver.actor, { at: recipient.at, nodeId: null })) return refuse("too_far");
  const helpless = refuseIdle(scene, recipient);
  if (helpless) return helpless;
  const source = await findBagSource(giver.persId, item);
  if (!source) return refuse("gone", "Цієї речі вже немає в спорядженні");
  if (!(await isItemOfPersRuleset(persId, source.item))) return refuse("invalid", OTHER_EDITION);
  const owners = [giver.actor.ownerUserId, recipient.ownerUserId].filter((owner) => owner !== null);
  /// Між власними героями питати нікого.
  if (recipient.ownerUserId === scene.viewer.userId) return { owners, apply: (tx) => moveBetweenBags(tx, giver, { persId, name: recipient.name }, item, quantity) };
  return {
    owners,
    apply: async (tx) => {
      const offer = { toMemberId, itemName: source.name.slice(0, 120), quantity };
      await tx.gameWorldLootRequest.upsert({
        where: { fromMemberId_itemKind_itemId: { fromMemberId: giver.memberId, itemKind: item.kind, itemId: item.id } },
        create: { worldId: scene.world.id, fromMemberId: giver.memberId, itemKind: item.kind, itemId: item.id, ...offer }, update: { worldId: scene.world.id, ...offer },
      });
      return { message: `${recipient.name}: чекаємо згоди` };
    },
  };
}

async function moveBetweenBags(tx: Transaction, giver: { memberId: number; persId: number }, recipient: { persId: number; name: string }, item: LootItemRef, asked: number): Promise<PlanResult> {
  const goods = await takeOutOfBag(tx, giver.persId, item, asked);
  await putIntoBag(tx, recipient.persId, goods, goods.quantity);
  await dropStaleOffers(tx, giver.memberId, item);
  return { message: `${describeLootName(goods.name, goods.quantity)} — тепер у героя ${recipient.name}` };
}

export async function planAnswerLoot(scene: Scene, { requestId, isAccepted }: LootCommand<"loot-answer">): Promise<Planned> {
  const { viewer } = scene;
  const request = await prisma.gameWorldLootRequest.findFirst({ where: { id: requestId, worldId: scene.world.id }, include: { toMember: { select: { userId: true, persId: true, pers: { select: { name: true } } } }, fromMember: { select: { userId: true, persId: true } } } });
  const isRecipient = request?.toMember.userId === viewer.userId;
  if (!request || !(viewer.isGm || isRecipient || request.fromMember?.userId === viewer.userId)) return refuse("gone", "На цей запит уже відповіли");
  const owners = [request.toMember.userId, ...(request.fromMember ? [request.fromMember.userId] : [])];
  const close = (tx: Transaction) => tx.gameWorldLootRequest.deleteMany({ where: { id: requestId } });
  if (!isAccepted) return { owners, apply: async (tx) => void (await close(tx)) };
  const persId = request.toMember.persId;
  if (persId === null) return refuse("gone");
  const claim = async (tx: Transaction) => {
    if (!(await close(tx)).count) throw new PlanRefusal("gone", "На цей запит уже відповіли");
  };
  if (request.lootId !== null) {
    if (!viewer.isGm) return refuse("forbidden", "Дозволити може лише майстер");
    const { lootId, quantity, toMemberId } = request;
    return { owners, apply: async (tx) => {
      await claim(tx);
      return moveLootToBag(tx, scene, lootId, { persId, memberId: toMemberId }, quantity);
    } };
  }
  if (!viewer.isGm && !isRecipient) return refuse("forbidden", "Прийняти може лише той, кому дають");
  return planOfferAcceptance(scene, { ...request, persId, name: request.toMember.pers?.name ?? "Герой", claim, owners });
}

type Offer = { fromMemberId: number | null; toMemberId: number; itemKind: string | null; itemId: number | null; quantity: number; persId: number; name: string; fromMember: { persId: number | null } | null; claim: (tx: Transaction) => Promise<void>; owners: number[] };

async function planOfferAcceptance(scene: Scene, { fromMemberId, toMemberId, itemKind, itemId, quantity, persId, name, fromMember, claim, owners }: Offer): Promise<Planned> {
  const giver = findActor(scene, { kind: "hero", memberId: fromMemberId ?? 0 });
  const recipient = findActor(scene, { kind: "hero", memberId: toMemberId });
  if (!giver || !recipient || !fromMember?.persId || fromMemberId === null || itemId === null) return refuse("gone", "Цього героя тут немає");
  if (!scene.viewer.isGm && !canReach(scene, giver, { at: recipient.at, nodeId: null })) return refuse("too_far");
  const helpless = refuseIdle(scene, giver) ?? refuseIdle(scene, recipient);
  if (helpless) return helpless;
  const from = { memberId: fromMemberId, persId: fromMember.persId };
  const item: LootItemRef = { kind: itemKind === "weapon" || itemKind === "armor" ? itemKind : "magic", id: itemId };
  if (!(await findBagSource(from.persId, item))) return { owners, apply: async (tx) => {
    await claim(tx);
    return { message: "Речі вже немає в того, хто її пропонував" };
  } };
  return { owners, apply: async (tx) => {
    await claim(tx);
    return moveBetweenBags(tx, from, { persId, name }, item, quantity);
  } };
}
