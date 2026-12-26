import { z } from "zod";
import { findPropSpec } from "./props";
import type { PropNode, WorldNode } from "./nodes";
import { rowNumber } from "./row-number";
import type { WorldThing } from "./things";
import type { Vec3Mm } from "./units";

export const LOOT_KINDS = ["magic", "weapon", "armor"] as const;
export type LootKind = (typeof LOOT_KINDS)[number];
export type LootItemRef = { kind: LootKind; id: number };
export const LOOT_LOOKS = { bundle: "Клунок", weapon: "Зброя", armor: "Обладунок", potion: "Пляшечка", scroll: "Сувій", jewel: "Прикраса" } as const;
export type LootLook = keyof typeof LOOT_LOOKS;
export const isLootLook = (value: string): value is LootLook => Object.hasOwn(LOOT_LOOKS, value);
export const LOOT_QUANTITY_LIMIT = 99;
export const LOOT_WORLD_LIMIT = 200;
/// Розкладене майстром і покладене героями рахуються окремо, тож разом лежить удвічі більше.
export const LOOT_SHOWN_LIMIT = 2 * LOOT_WORLD_LIMIT;
export const LOOT_CHARGES_LIMIT = 100;
export const LOOT_CONSEQUENCE = "Потрапить у спорядження: не в руках, не вдягнено й не налаштовано.";

/// Торкаються не підлоги, а самої речі: точка трохи вища за опору.
const LYING_RISE_MM = 200;
const HOLDER_RISE_MM = 500;
const TOUCH_MM = 640;

const lootItem = z.object({ kind: z.enum(LOOT_KINDS), id: rowNumber });
const quantity = z.number().int().min(1).max(LOOT_QUANTITY_LIMIT);
const holderId = z.string().min(1).max(40).nullable();
const terms = {
  quantity,
  disguise: z.string().trim().max(80),
  isHidden: z.boolean(),
  isUnidentified: z.boolean(),
  needsApproval: z.boolean(),
  allowed: z.array(rowNumber).max(20),
};
const looks = Object.keys(LOOT_LOOKS) as [LootLook, ...LootLook[]];

export const lootPlacing = { nodeId: holderId, item: lootItem, look: z.enum(looks), chargesLeft: z.number().int().min(0).max(LOOT_CHARGES_LIMIT).nullable(), ...terms };
export const lootChange = { lootId: rowNumber, change: z.object({ look: z.enum(looks), ...terms }).partial() };
export const lootTaking = { lootId: rowNumber, quantity };
export const lootDropping = { item: lootItem, quantity, nodeId: holderId };
export const lootGiving = { item: lootItem, quantity, toMemberId: rowNumber };
export const lootAnswer = { requestId: rowNumber, isAccepted: z.boolean() };

export type LootTerms = { isUnidentified: boolean; needsApproval: boolean; allowedMemberIds: readonly number[] };
export type LootView = {
  id: number; at: Vec3Mm; nodeId: string | null; look: LootLook; quantity: number; isUnidentified: boolean;
  /// Невпізнаний предмет приходить гравцеві під назвою від майстра.
  name: string;
  /// Лише для впізнаного: id — рядок каталогу.
  item: LootItemRef | null;
  /// Сторінка каталогу; у власних предметів, зброї й обладунків її немає.
  page: string | null;
  charges: { current: number; max: number } | null;
  canTake: boolean; asksGm: boolean;
  gm: { disguise: string; isHidden: boolean; needsApproval: boolean; allowed: number[] } | null;
};
export type LootRequestView = { id: number; kind: "take" | "give"; name: string; quantity: number; fromName: string | null; toName: string; toMemberId: number; canAccept: boolean };
export type WorldLootView = { items: LootView[]; requests: LootRequestView[] };
export type BagItem = { item: LootItemRef; name: string; quantity: number; note: string | null };
export type LootOffer = { item: LootItemRef; name: string; ruleset: string; look: LootLook; chargesMax: number | null };

/// Важіль на моделі бочки лишається важелем: дотик має його тягнути, а не відкривати бочку.
export const isLootHolder = (node: WorldNode | undefined): node is PropNode => {
  const spec = node?.kind === "prop" && !node.pulls ? findPropSpec(node.model) : null;
  return spec !== null && (spec.holds === true || spec.category === "storage");
};

/// Скриню прибрали зі світу — речі лежать там, де вона стояла; скриню сховано від глядача — разом із нею сховано й речі.
export function findLootSpot(loot: { at: Vec3Mm; nodeId: string | null }, whole: readonly WorldNode[], shown: readonly WorldNode[]): { at: Vec3Mm; nodeId: string | null } | null {
  const holder = loot.nodeId === null ? undefined : whole.find((node) => node.id === loot.nodeId);
  if (!holder) return { at: loot.at, nodeId: null };
  return shown.some((node) => node.id === holder.id) ? { at: holder.at, nodeId: holder.id } : null;
}

export type LootThing = WorldThing & { isLoot: true };
export const isLootThing = (thing: WorldThing): thing is LootThing => "isLoot" in thing;

/// Дотик і досяжність тут ті самі, що й для світла: точка, до якої тягнеться рука.
export function toLootThing(key: string, name: string, { at: [x, y, z], nodeId }: { at: Vec3Mm; nodeId: string | null }): LootThing {
  return { isLoot: true, key, nodeId: nodeId ?? key, kind: "light", name, at: [x, y + (nodeId ? HOLDER_RISE_MM : LYING_RISE_MM), z], yaw: 0, width: TOUCH_MM, height: TOUCH_MM, depth: TOUCH_MM, state: "on", isSecret: false };
}

/// Зазирнути можна в кожну скриню: чи є в ній щось, до дотику не знає ніхто, крім майстра.
export function listLootThings(nodes: readonly WorldNode[], items: readonly LootView[]): LootThing[] {
  const holders = nodes.filter(isLootHolder).map((node) => toLootThing(node.id, node.name ?? findPropSpec(node.model)?.name ?? "Скриня", { at: node.at, nodeId: node.id }));
  const holderKeys = new Set(holders.map(({ key }) => key));
  const lying = items.filter(({ nodeId }) => nodeId === null || !holderKeys.has(nodeId)).map(toLyingThing);
  return [...lying, ...holders];
}
const buildLootKey = (lootId: number) => `loot:${lootId}`;
/// Покладене в бочку до того, як вона стала важелем, беруть окремо, біля її підніжжя.
function toLyingThing({ id, name, quantity, at, nodeId }: LootView): LootThing {
  const key = buildLootKey(id);
  return { ...toLootThing(key, describeLootName(name, quantity), { at, nodeId: null }), nodeId: nodeId ?? key };
}
export const listLootOf = ({ key }: Pick<WorldThing, "key">, items: readonly LootView[]) => items.filter(({ id, nodeId }) => nodeId === key || buildLootKey(id) === key);

export const isLootAllowed = ({ allowedMemberIds }: Pick<LootTerms, "allowedMemberIds">, memberId: number) => !allowedMemberIds.length || allowedMemberIds.includes(memberId);
/// У листі CHAR немає невпізнаних речей: хто таку забирає, той дізнається назву, тож слово за майстром.
export const asksGmForLoot = ({ isUnidentified, needsApproval }: Pick<LootTerms, "isUnidentified" | "needsApproval">) => isUnidentified || needsApproval;

export const findDefaultLook = (kind: LootKind, itemType?: string): LootLook => {
  if (kind !== "magic") return kind;
  const looksByType: Record<string, LootLook> = { WEAPON: "weapon", STAFF: "weapon", ROD: "weapon", WAND: "weapon", ARMOR: "armor", POTION: "potion", SCROLL: "scroll", RING: "jewel" };
  return looksByType[itemType ?? ""] ?? "bundle";
};
export const describeDisguise = (disguise: string | null, look: LootLook) => disguise?.trim() || `Невідома річ: ${LOOT_LOOKS[look].toLowerCase()}`;
export const describeLootName = (name: string, count: number) => (count > 1 ? `${name} ×${count}` : name);
