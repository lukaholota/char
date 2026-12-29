// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

const steps = vi.hoisted((): string[] => []);
const restoreSpellSlot = vi.hoisted(() => vi.fn(async () => ({ success: true, currentSpellSlots: [4, 2, 0, 0, 0, 0, 0, 0, 0] })));
const spendSpellSlot = vi.hoisted(() => vi.fn(async () => { steps.push("slot"); return { success: true, currentSpellSlots: [4, 1, 0, 0, 0, 0, 0, 0, 0] }; }));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/actions/spell-actions", () => ({ removeSpellFromPers: vi.fn(), setSpellPrepared: vi.fn(), updateSpellBadgeForPers: vi.fn() }));
vi.mock("@/lib/actions/spell-slots", () => ({ spendPactSlot: vi.fn(), spendSpellSlot, restorePactSlot: vi.fn(), restoreSpellSlot }));
vi.mock("@/lib/actions/feature-uses", () => ({ spendFeatureUse: vi.fn(), restoreFeatureUse: vi.fn(), setFeatureActive: vi.fn() }));
vi.mock("@/hooks/useOfflineQueue", () => ({
  useOfflineQueue: () => ({ isOnline: true, commitOperation: async (operation: { operationId: string }, send: (operationId: string) => Promise<unknown>) => ({ queued: false, result: await send(operation.operationId) }) }),
}));
vi.mock("@/lib/components/characterSheet/AddSpellDialog", () => ({ default: () => null }));

import MagicSlide from "@/lib/components/characterSheet/slides/MagicSlide";
import { registerReadyMapBoard } from "@/lib/components/game/area-cast";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { cancelLeapCast, useLeapCastStore } from "@/lib/components/game/leap-cast";
import { markOpenWorldScene } from "@/lib/components/game/open-room-roll";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";

const ROOM = 119;
const wizard = {
  persId: 7, ruleset: "RULES_2014", level: 3, str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10,
  currentSpellSlots: [4, 2, 0, 0, 0, 0, 0, 0, 0], currentPactSlots: 0,
  class: { name: "WIZARD_2014", primaryCastingStat: "INT", spellcastingType: "FULL" }, subclass: null, race: { name: "HUMAN_2014" }, feats: [], multiclasses: [],
  persSpells: [{ persSpellId: 1, spellId: 1, isPrepared: true, badgeText: "Чарівник", excludeFromPreparedCount: false, excludeFromKnownCount: false, spell: { spellId: 1, name: "Туманний крок [Misty Step]", engName: "Misty Step", level: 2, ruleset: "RULES_2014", castingTime: "1 бонусна дія", range: "На себе" } }],
} as unknown as PersWithRelations;

let releaseBoard = () => undefined as void;
const stopWatching = useLeapCastStore.subscribe(({ cast }) => { if (cast) steps.push("place"); });

const MASTER = 1;
const PLAYER_HERO = { userId: 2, heroId: 1, persId: 7 };
const MASTER_HEROES = [{ userId: MASTER, heroId: 4, persId: 6 }, { userId: MASTER, heroId: 5, persId: 7 }];

function openRoom(myRole: "PLAYER" | "GM", sceneId: number | null, members: object[] = []) {
  useGameSessionStore.setState({ active: { id: ROOM, name: "Урвище" } } as never);
  useGameSessionLiveStore.setState({ view: { id: ROOM, myRole, myUserId: MASTER, members, creatures: [], combat: { round: 2, currentId: 4, combatants: [] } } } as never);
  markOpenWorldScene(sceneId);
}

async function castMistyStep() {
  render(<MagicSlide pers={wizard} spellcastingSources={[]} onPersUpdate={vi.fn()} />);
  const trigger = screen.getByRole("button", { name: /^Накласти «Туманний крок/ });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "touch" });
  fireEvent.click(trigger, { detail: 1 });
  fireEvent.click(await screen.findByRole("menuitem", { name: /Слот 2-го рівня/ }));
  await waitFor(() => expect(spendSpellSlot).toHaveBeenCalledWith(7, 2, expect.any(String)));
}

beforeEach(() => {
  steps.length = 0;
  useLeapCastStore.setState({ cast: null });
  useSheetPersStore.setState({ pers: { persId: 7, name: "Мірель" } });
  releaseBoard = registerReadyMapBoard(ROOM, true);
});
afterEach(() => {
  releaseBoard();
  cleanup();
  vi.clearAllMocks();
});

it("«Туманний крок» з аркуша списує комірку й лише тоді просить місце в поточному ході", async () => {
  openRoom("PLAYER", 67);
  await castMistyStep();
  expect(steps).toEqual(["slot", "place"]);
  expect(spendSpellSlot).toHaveBeenCalledTimes(1);
  expect(useLeapCastStore.getState().cast).toMatchObject({ roomId: ROOM, spell: "misty-step", name: "Туманний крок", turnId: "2:4", isPicking: true });
  stopWatching();
});

it("майстер чаклує у 3D за власного героя, чий лист відкрито, і скасування повертає комірку", async () => {
  openRoom("GM", 67, MASTER_HEROES);
  await castMistyStep();
  expect(useLeapCastStore.getState().cast).toMatchObject({ spell: "misty-step", casterPersId: 7, isPicking: true });
  cancelLeapCast();
  await waitFor(() => expect(restoreSpellSlot).toHaveBeenCalledTimes(1));
  expect(restoreSpellSlot).toHaveBeenCalledWith(7, 2, expect.any(String));
});

it.each([
  ["гравцеві без відкритого 3D", "PLAYER", null, []],
  ["майстрові без героя", "GM", 67, [{ userId: MASTER, heroId: 9, persId: null }]],
  ["майстрові з листа гравця", "GM", 67, [MASTER_HEROES[0], PLAYER_HERO]],
  ["майстрові з героєм на пласкій мапі", "GM", null, MASTER_HEROES],
] as const)("%s комірку списано, а місця не просить", async (_, role, sceneId, members) => {
  openRoom(role, sceneId, [...members]);
  await castMistyStep();
  expect(useLeapCastStore.getState().cast).toBeNull();
});
