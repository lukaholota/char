import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import type { AreaShape } from "@/rules/game-areas";
import type { Ruleset } from "@/rules/types";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { createIdempotencyKey, MAX_QUEUED_AGE_MS } from "./game-roll-outbox";

export type ZoneForm = { ruleset: Ruleset; shape: AreaShape; sizeFeet: number };
/// entry — рядок журналу для зони, яку поставили з листа без кидка: інших слідів чаклування в неї немає.
export type ZoneEntry = { engName: string; name: string; ruleset: Ruleset; choice?: string };
export type ZoneOrder = { sceneId: number; actorKey: string; spell: string; volume: SpellVolume; choice?: string; rollKey: string | null; entry?: ZoneEntry };
/// commandId сталий, тож повторене замовлення сервер упізнає за квитанцією і другої зони не поставить.
/// known — зони, що були до надсилання: за ними нову впізнають і після перезавантаження. isPlaced — сервер прийняв, але рядка журналу ще немає.
export type QueuedZone = ZoneOrder & { commandId: string; queuedAt: number; known?: readonly number[]; isPlaced?: true };
type ZoneOrders = { queue: readonly QueuedZone[]; held: ZoneOrder | null };

/// Довідник зон важкий, тож його тримає світ: поза ним findForm немає, і лист чаклує як звичайно.
let findForm: ((engName: string, slotLevel: number) => ZoneForm | null) | null = null;
const rolls = new Map<string, DiceRollContext>();

/// Комірку вже списано, тож замовлення переживає перезавантаження: до відповіді сервера, а з рядком журналу — доки зона не зʼявиться у знімку.
export const useZoneOrderStore = create<ZoneOrders>()(persist((): ZoneOrders => ({ queue: [], held: null }), { name: "holota-zone-orders", storage: createJSONStorage(() => sessionStorage) }));

export function registerZoneForms(find: (engName: string, slotLevel: number) => ZoneForm | null) {
  findForm = find;
  return () => {
    if (findForm === find) findForm = null;
  };
}

export const findZoneForm = (engName: string, slotLevel = 0): ZoneForm | null => findForm?.(engName, slotLevel) ?? null;

let standingSpells: ReadonlySet<string> = new Set();
export const noteStandingZones = (spells: readonly string[]) => void (standingSpells = new Set(spells));
export const isZoneStanding = (spell: string) => standingSpells.has(spell);

/// Те саме закляття того самого заклинача, накладене знову, замінює замовлення без відповіді.
export const orderZone = (order: ZoneOrder) =>
  useZoneOrderStore.setState(({ queue }) => ({
    queue: [...queue.filter(({ actorKey, spell }) => actorKey !== order.actorKey || spell !== order.spell), { ...order, commandId: createIdempotencyKey(), queuedAt: Date.now() }],
  }));

export const settleZone = (commandId: string) => useZoneOrderStore.setState(({ queue }) => ({ queue: queue.filter((order) => order.commandId !== commandId) }));

export const trackZone = (commandId: string, change: Pick<QueuedZone, "known" | "isPlaced">) =>
  useZoneOrderStore.setState(({ queue }) => ({ queue: queue.map((order) => (order.commandId === commandId ? { ...order, ...change } : order)) }));

export const isZoneOrderLate = ({ queuedAt }: QueuedZone) => Date.now() - queuedAt > MAX_QUEUED_AGE_MS;

/// Зона з кидком чекає, доки кидок дійде до журналу: скасований кидок має прибрати і її.
export const holdZone = (order: ZoneOrder) => useZoneOrderStore.setState({ held: order });

export function releaseZone(volume: SpellVolume, rollKey: string) {
  const { held } = useZoneOrderStore.getState();
  if (!held || JSON.stringify(held.volume) !== JSON.stringify(volume)) return;
  useZoneOrderStore.setState({ held: null });
  orderZone({ ...held, rollKey });
}

/// Кидок заклинання, яким нагадування про зону запропонує кинути шкоду.
export const rememberZoneRoll = (spell: string, roll: DiceRollContext) => void rolls.set(spell, roll);
export const findZoneRoll = (spell: string): DiceRollContext | null => rolls.get(spell) ?? null;
