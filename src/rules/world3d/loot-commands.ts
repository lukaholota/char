import { z } from "zod";
import { LOOT_CHARGES_LIMIT, LOOT_KINDS, LOOT_LOOKS, LOOT_QUANTITY_LIMIT, type LootLook } from "./loot";
import { rowNumber } from "./row-number";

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
