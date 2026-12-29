import { prisma } from "@/lib/prisma";
import { findItemChargeRules } from "@/rules/magic-item-charge-text";
import { asksGmForLoot, findDefaultLook, isLootAllowed, type LootOffer, type LootRequestView, type LootView, type WorldLootView } from "@/rules/world3d/loot";
import { findLootShape, findOwnShape, isRealItem } from "@/rules/world3d/loot-shapes";
import type { WorldActor } from "@/server/db/game-world-actors";
import { createLootSight, findLootShownName, findLootTrueName, listLootRows, readLootItem, readLootLook, toLootSource, type LootRow, type LootScene, type LootSpot } from "@/server/db/game-world-loot";
import { toMagicSource, translateArmor, translateWeapon } from "@/server/db/game-world-loot-items";
import type { WorldViewer } from "@/server/db/game-worlds";

type OwnHero = WorldActor & { ref: { kind: "hero"; memberId: number } };
const SEARCH_LIMIT = 30;

type RequestRow = { id: number; lootId: number | null; itemName: string | null; quantity: number; toMemberId: number; toUserId: number; toName: string | null; fromUserId: number | null; fromName: string | null };
export type WorldLoot = { rows: readonly LootRow[]; requests: readonly RequestRow[] };

export async function readWorldLoot(worldId: number): Promise<WorldLoot> {
  const [rows, requests] = await Promise.all([
    listLootRows(worldId),
    prisma.$queryRaw<RequestRow[]>`
      SELECT q.loot_request_id AS id, q.loot_id AS "lootId", q.item_name AS "itemName", q.quantity, q.to_member_id AS "toMemberId",
        taker.user_id AS "toUserId", taker_pers.name AS "toName", giver.user_id AS "fromUserId", giver_pers.name AS "fromName"
      FROM game_world_loot_request q
      JOIN game_session_member taker ON taker.game_session_member_id = q.to_member_id
      LEFT JOIN pers taker_pers ON taker_pers.pers_id = taker.pers_id
      LEFT JOIN game_session_member giver ON giver.game_session_member_id = q.from_member_id
      LEFT JOIN pers giver_pers ON giver_pers.pers_id = giver.pers_id
      WHERE q.world_id = ${worldId} ORDER BY q.loot_request_id`,
  ]);
  return { rows, requests };
}

/// Гравець не дізнається ні про приховане, ні про вміст скрині, до якої не дотягнутися: ні назви, ні самого факту.
export function buildWorldLootView(scene: LootScene, { rows, requests }: WorldLoot): WorldLootView {
  const { viewer, actors } = scene;
  const heroes = actors.filter((actor): actor is OwnHero => actor.ref.kind === "hero" && actor.ownerUserId === viewer.userId);
  const findSpot = createLootSight(scene);
  return { items: rows.flatMap((row) => buildLootView(viewer, heroes, row, findSpot(row)) ?? []), requests: requests.flatMap((request) => buildRequestView(request, rows, viewer) ?? []) };
}

function buildLootView(viewer: WorldViewer, heroes: readonly OwnHero[], row: LootRow, spot: LootSpot | null): LootView | null {
  if (!spot) return null;
  const isKnown = viewer.isGm || !row.isUnidentified;
  const look = readLootLook(row);
  return {
    id: row.id, ...spot, look, shape: findLootShape(toLootSource(row), { look, isUnidentified: row.isUnidentified }, viewer.isGm), quantity: row.quantity, isUnidentified: row.isUnidentified,
    name: isKnown ? findLootTrueName(row) : findLootShownName(row),
    item: isKnown ? readLootItem(row) : null,
    page: isKnown ? findCatalogPage(row) : null,
    charges: isKnown && row.chargesMax !== null ? { current: row.chargesCurrent ?? row.chargesMax, max: row.chargesMax } : null,
    canTake: viewer.isGm || heroes.some(({ ref }) => isLootAllowed(row, ref.memberId)),
    asksGm: !viewer.isGm && asksGmForLoot(row),
    gm: viewer.isGm ? { disguise: row.disguiseName ?? "", isHidden: row.isHidden, needsApproval: row.needsApproval, allowed: row.allowedMemberIds } : null,
  };
}

const findCatalogPage = ({ magicItemId, magicItem }: LootRow) => (magicItem && !magicItem.homebrewEntry ? `${magicItem.ruleset === "RULES_2024" ? "/2024" : ""}/magic-items/${magicItemId}` : null);

/// Запит бачать майстер і ті, кого він стосується.
function buildRequestView({ id, lootId, itemName, quantity, toMemberId, toUserId, toName, fromUserId, fromName }: RequestRow, rows: readonly LootRow[], { isGm, userId }: WorldViewer): LootRequestView | null {
  if (!isGm && toUserId !== userId && fromUserId !== userId) return null;
  const row = rows.find((loot) => loot.id === lootId);
  if (lootId !== null && !row) return null;
  return {
    id, kind: row ? "take" : "give", quantity, toMemberId, fromName, toName: toName ?? "Герой",
    name: row ? (isGm ? findLootTrueName(row) : findLootShownName(row)) : itemName ?? "Річ",
    canAccept: isGm || (!row && toUserId === userId),
  };
}

/// Каталог для майстра — лише тих редакцій, якими грають герої кімнати: чужа річ на лист не ляже.
export async function searchLootCatalog(sessionId: number, query: string): Promise<LootOffer[]> {
  const heroes = await prisma.gameSessionMember.findMany({ where: { gameSessionId: sessionId, persId: { not: null } }, select: { pers: { select: { ruleset: true } } } });
  const found = [...new Set(heroes.flatMap(({ pers }) => pers?.ruleset ?? []))];
  const rulesets = found.length ? found : ["RULES_2014" as const];
  const [magic, weapons, armors] = await Promise.all([
    prisma.magicItem.findMany({
      where: { name: { contains: query, mode: "insensitive" }, OR: [{ homebrewEntry: null, ruleset: { in: rulesets } }, { homebrewEntry: { deletedAt: null, OR: [{ ruleset: null }, { ruleset: { in: rulesets } }] } }] },
      orderBy: { name: "asc" }, take: SEARCH_LIMIT, select: { magicItemId: true, name: true, engName: true, itemType: true, description: true, ruleset: true, baseWeapon: { select: { name: true } }, baseArmor: { select: { name: true } } },
    }),
    prisma.weapon.findMany({ where: { ruleset: { in: rulesets } }, orderBy: { weaponId: "asc" }, select: { weaponId: true, name: true, ruleset: true } }),
    prisma.armor.findMany({ where: { ruleset: { in: rulesets } }, orderBy: { armorId: "asc" }, select: { armorId: true, name: true, ruleset: true } }),
  ]);
  const wanted = query.toLocaleLowerCase("uk");
  const isWanted = (label: string) => label.toLocaleLowerCase("uk").includes(wanted);
  const listOwn = (kind: "weapon" | "armor", rows: readonly { id: number; name: string; ruleset: string }[], translate: (name: string) => string): LootOffer[] =>
    rows.filter(({ name }) => isRealItem(name) && isWanted(translate(name))).map(({ id, name, ruleset }) => ({ item: { kind, id }, name: translate(name), ruleset, look: findDefaultLook(kind), shape: findOwnShape({ kind, name }) ?? "bag", chargesMax: null }));
  return [
    ...listOwn("weapon", weapons.map(({ weaponId: id, ...row }) => ({ id, ...row })), translateWeapon),
    ...listOwn("armor", armors.map(({ armorId: id, ...row }) => ({ id, ...row })), translateArmor),
    ...magic.map((item) => ({ item: { kind: "magic" as const, id: item.magicItemId }, name: item.name, ruleset: item.ruleset, look: findDefaultLook("magic", item.itemType), shape: findOwnShape(toMagicSource(item)) ?? "bag", chargesMax: findItemChargeRules(item.description).chargesMax })),
  ].slice(0, SEARCH_LIMIT);
}

/// Спорядження відкриваємо лише власникові героя й майстрові.
export async function findHeroPersId(sessionId: number, memberId: number, viewer: Pick<WorldViewer, "userId" | "isGm">): Promise<number | null> {
  const member = await prisma.gameSessionMember.findFirst({ where: { id: memberId, gameSessionId: sessionId, ...(viewer.isGm ? {} : { userId: viewer.userId }) }, select: { persId: true } });
  return member?.persId ?? null;
}

