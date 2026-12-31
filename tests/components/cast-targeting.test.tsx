// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

const publishGameRoll = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/games/room-tabs", () => ({ showRoomTab: vi.fn() }));
vi.mock("@/lib/components/game/game-roll-publisher", async (load) => ({ ...(await load<object>()), publishGameRoll }));

import { registerReadyMapBoard } from "@/lib/components/game/area-cast";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { cancelMapTargeting, confirmMapTargets, pickMapTarget, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { markOpenWorldScene } from "@/lib/components/game/open-room-roll";
import { openCantripCast, openSpellCast } from "@/lib/components/game/open-spell-cast";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";

const view = { id: 1, myRole: "PLAYER", myPersId: 7, myPersIds: [7], members: [{ persId: 7 }], creatures: [{ id: 3 }, { id: 4 }] } as unknown as GameSessionView;
const giveBack = vi.fn();
const keep = vi.fn();
const cast = (engName: string) => openSpellCast({ engName, name: engName, ruleset: "RULES_2014", slotLevel: 2, slotLabel: "Слот 2-го рівня", isSlotSpent: true, spending: { giveBack, keep } }, null);
const readTargeting = () => useMapTargetingStore.getState().targeting;
const readPublications = () => publishGameRoll.mock.calls.map(([target, publication]) => ({ persId: target.persId, castTargets: publication.castTargets, spell: publication.roll.worldCue.spell }));

let leaveMap: () => void;
beforeEach(() => {
  useGameSessionStore.setState({ active: { id: 1, name: "Кімната" }, visibilityBySession: {} } as never);
  useSheetPersStore.setState({ pers: { persId: 7 } } as never);
  resetLiveSession(1);
  useGameSessionLiveStore.setState({ view });
  leaveMap = registerReadyMapBoard(1, false);
  markOpenWorldScene(5);
});
afterEach(() => {
  leaveMap();
  markOpenWorldScene(null);
  useMapTargetingStore.setState({ targeting: null });
  resetLiveSession(null);
  vi.clearAllMocks();
});

describe("закляття без кидка питає «на кого»", () => {
  it("обрана ціль іде в подію, а слот лишається витраченим; до підтвердження нічого не публікується", () => {
    cast("Hold Person");
    expect(readTargeting()).toMatchObject({ maxPicks: 1, roll: { title: "Hold Person" } });
    expect(publishGameRoll).not.toHaveBeenCalled();
    useSheetPersStore.setState({ pers: null } as never);
    pickMapTarget({ creatureId: 3 });
    confirmMapTargets(view);
    expect(keep).toHaveBeenCalledExactlyOnceWith([{ creatureId: 3 }]);
    expect(giveBack).not.toHaveBeenCalled();
    expect(readPublications()).toEqual([{ persId: 7, castTargets: { creatureIds: [3], persIds: [] }, spell: "Hold Person" }]);
  });

  it("«Без цілі» накладає без цілей", () => {
    cast("Hold Person");
    confirmMapTargets(view, []);
    expect(keep).toHaveBeenCalledOnce();
    expect(readPublications()).toEqual([{ persId: 7, castTargets: undefined, spell: "Hold Person" }]);
  });

  it("скасування повертає слот і нічого не публікує", () => {
    cast("Hold Person");
    cancelMapTargeting();
    expect(giveBack).toHaveBeenCalledOnce();
    expect(keep).not.toHaveBeenCalled();
    expect(publishGameRoll).not.toHaveBeenCalled();
  });

  it("кілька цілей: повторний дотик прибирає, а взяти можна менше, ніж дозволено", () => {
    cast("Bless");
    expect(readTargeting()).toMatchObject({ maxPicks: 3 });
    [3, 4, 3].forEach((creatureId) => pickMapTarget({ creatureId }));
    confirmMapTargets(view);
    expect(readPublications()[0].castTargets).toEqual({ creatureIds: [4], persIds: [] });
  });

  it("замовляння на іншого теж питає", () => {
    openCantripCast({ engName: "Guidance", name: "Напуття", ruleset: "RULES_2014" }, null);
    expect(readTargeting()).not.toBeNull();
    expect(publishGameRoll).not.toHaveBeenCalled();
  });

  it.each(["Shield", "homebrew"])("«%s» накладається одразу", (engName) => {
    cast(engName);
    expect(readTargeting()).toBeNull();
    expect(keep).toHaveBeenCalledOnce();
    expect(readPublications()).toEqual([{ persId: 7, castTargets: undefined, spell: engName }]);
  });

  it("без 3D-світу не питає", () => {
    markOpenWorldScene(null);
    cast("Hold Person");
    expect(readTargeting()).toBeNull();
    expect(keep).toHaveBeenCalledOnce();
  });
});
