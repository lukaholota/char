// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

const mocks = vi.hoisted(() => ({ stepMagicItemCharges: vi.fn(), toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/actions/magic-item-actions", () => ({ setMagicItemChargesMax: vi.fn(), stepMagicItemCharges: mocks.stepMagicItemCharges, drinkPotion: vi.fn(), updateMagicItem: vi.fn(), deleteMagicItem: vi.fn() }));
vi.mock("@/lib/actions/game-area-spells", () => ({ listAreaSpellsAction: async () => ({ ok: true, value: { spells: [{ name: "Вогняна куля", engName: "Fireball", shape: "circle", sizeFeet: 20, isKnown: true }] } }) }));
vi.mock("@/lib/components/characterSheet/AddMagicItemDialog", () => ({ default: () => null }));
vi.mock("@/lib/components/characterSheet/PersHouseRulesDialog", () => ({ PersHouseRulesDialog: ({ trigger }: { trigger: ReactNode }) => trigger }));

import { MagicItemsCard } from "@/lib/components/characterSheet/MagicItemsCard";
import { cancelAreaCast, castOnArea, registerReadyMapBoard, useAreaCastStore } from "@/lib/components/game/area-cast";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { cancelMapTargeting, confirmMapTargets, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { clearOfflineQueue, readOfflineQueue } from "@/lib/offline/queue";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";

const view = { id: 1, myRole: "PLAYER", myPersId: 7, myPersIds: [7], members: [], creatures: [{ id: 3, label: "Гоблін 1" }] } as unknown as GameSessionView;
const ROD = "**Промінь (витрачає 1 заряд).** Дистанційна атака заклинанням: +7 до влучання. Влучання: 5к10 силової шкоди.\n\nПредмет має 3 заряди.";

const openItem = (ruleset: string, name: string, engName: string, description: string) => {
  const link = {
    persMagicItemId: 41, persId: 7, magicItemId: 1, isEquipped: true, isAttuned: false, chargesMax: 5, chargesCurrent: 5, persWeaponId: null, quantity: 1,
    magicItem: { magicItemId: 1, name, engName, rarity: "RARE", itemType: "WONDROUS_ITEM", requiresAttunement: false, imageKey: null, description },
  };
  const pers = { persId: 7, level: 5, class: { name: "FIGHTER" }, multiclasses: [], magicItems: [link], weapons: [], currentHp: 5, maxHp: 10, ruleset, name: "Герой" } as unknown as PersWithRelations;
  render(<MagicItemsCard pers={pers} />);
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
  return within(screen.getByRole("dialog"));
};
const throwBead = async (ruleset: string) => {
  fireEvent.click(openItem(ruleset, "Намисто вогняних куль", "Necklace of Fireballs", "Намисто з намистинами.").getByRole("button", { name: "Кинути" }));
  await waitFor(() => expect(useAreaCastStore.getState().cast).not.toBeNull());
};
const fireRod = async (ruleset: string) => {
  fireEvent.click(openItem(ruleset, "Жезл", "Rod", ROD).getByRole("button", { name: /витратить 1 заряд$/ }));
  await waitFor(() => expect(useMapTargetingStore.getState().targeting).not.toBeNull());
};
const listSteps = () => mocks.stepMagicItemCharges.mock.calls.map(([, step]) => step);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

let leaveMap: () => void;
beforeEach(() => {
  mocks.stepMagicItemCharges.mockResolvedValue({ success: true });
  useGameSessionStore.setState({ active: { id: 1, name: "Кімната" }, visibilityBySession: {}, targetCreatureBySession: {}, targetHeroBySession: {} });
  resetLiveSession(1);
  useGameSessionLiveStore.setState({ view });
  leaveMap = registerReadyMapBoard(1, true);
});
afterEach(() => {
  cleanup();
  leaveMap();
  clearOfflineQueue();
  useDiceUIStore.getState().close();
  useMapTargetingStore.setState({ targeting: null });
  useAreaCastStore.setState({ cast: null });
  useGameSessionStore.setState({ active: null });
  resetLiveSession(null);
  vi.clearAllMocks();
});

describe.each(["RULES_2014", "RULES_2024"])("заряди предмета й приціл на мапі, %s", (ruleset) => {
  it("скасована зона повертає заряд раз", async () => {
    await throwBead(ruleset);
    act(() => { cancelAreaCast(); cancelAreaCast(); });
    await settle();
    expect(listSteps()).toEqual([-1, 1]);
    expect(mocks.toast.info).toHaveBeenCalledWith("Заряди повернуто");
  });

  it("скасований промінь з опису предмета теж", async () => {
    await fireRod(ruleset);
    act(() => { cancelMapTargeting(); cancelMapTargeting(); });
    await settle();
    expect(listSteps()).toEqual([-1, 1]);
  });

  it("кинуте заряд витратило", async () => {
    await throwBead(ruleset);
    act(() => castOnArea(useAreaCastStore.getState().cast!, { creatureIds: [3], persIds: [] }));
    cleanup();
    await fireRod(ruleset);
    act(() => confirmMapTargets(view, []));
    await settle();
    expect(listSteps()).toEqual([-1, -1]);
  });

  it("без мережі повернення стає в чергу", async () => {
    await throwBead(ruleset);
    mocks.stepMagicItemCharges.mockRejectedValue(new Error("немає мережі"));
    act(() => cancelAreaCast());
    await settle();
    expect(readOfflineQueue()).toMatchObject([{ kind: "magic-item-charges", persMagicItemId: 41, step: 1, persId: 7 }]);
  });

  it("відмовлену витрату не кидає й не повертає", async () => {
    mocks.stepMagicItemCharges.mockResolvedValue({ success: false, error: "Немає зарядів" });
    fireEvent.click(openItem(ruleset, "Жезл", "Rod", ROD).getByRole("button", { name: /витратить 1 заряд$/ }));
    await settle();
    expect(useMapTargetingStore.getState().targeting).toBeNull();
    expect(listSteps()).toEqual([-1]);
  });
});
