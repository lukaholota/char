// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useRoomBeastHitPoints, useRoomCombatState, useRoomConcentration } from "@/lib/components/game/useRoomHeroState";
import { clearOfflineQueue, queueOfflineOperation } from "@/lib/offline/queue";
import type { OfflineOperation } from "@/lib/offline/operations";
import { findConcentration, followRoomConcentration } from "@/lib/logic/pers-effect-rows";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { GameSessionView } from "@/server/db/game-sessions";

const buildCombat = (currentHp: number) => ({ currentHp, maxHp: 30, tempHp: 0, deathSaveSuccesses: 0, deathSaveFailures: 0, isDead: false, heroicInspirationCount: 0, canStackHeroicInspiration: false });

function showConcentration(spellId: number | null, world: GameSessionView["world"]) {
  const members = [{ persId: 20, heroState: { combat: buildCombat(27), beastHitPoints: null, concentrationSpellId: spellId } }];
  act(() => useGameSessionLiveStore.setState({ view: { members, world } as unknown as GameSessionView }));
}

function showRoom(hitPoints: Record<number, number>, beastHitPoints: string | null = null) {
  const members = Object.entries(hitPoints).map(([persId, currentHp]) => ({ persId: Number(persId), heroState: { combat: buildCombat(currentHp), beastHitPoints } }));
  act(() => useGameSessionLiveStore.setState({ view: { members } as unknown as GameSessionView }));
}

const queuedDetails: OfflineOperation = { kind: "details", patch: { notes: "Нотатка" }, operationId: "op-1", persId: 20, createdAt: "2026-12-22T10:00:00.000Z" };

afterEach(() => {
  act(() => {
    clearOfflineQueue();
    useGameSessionLiveStore.setState({ view: null });
  });
});

describe("хіти з кімнати на відкритому листі", () => {
  it("хіти, які змінив майстер, доходять до листа; зміни іншого героя — ні", () => {
    const applyCombatState = vi.fn();
    showRoom({ 20: 27, 30: 10 });
    renderHook(() => useRoomCombatState(20, applyCombatState));
    showRoom({ 20: 27, 30: 5 });
    expect(applyCombatState).not.toHaveBeenCalled();

    showRoom({ 20: 26, 30: 5 });
    expect(applyCombatState).toHaveBeenCalledExactlyOnceWith(buildCombat(26));
  });

  it("щойно відкритий лист не відкочується до старішого стану кімнати", () => {
    const applyCombatState = vi.fn();
    showRoom({ 20: 12 });
    renderHook(() => useRoomCombatState(20, applyCombatState));
    expect(applyCombatState).not.toHaveBeenCalled();
  });

  it("поки є незбережені офлайн-зміни, стан кімнати чекає, а після відправки застосовується", () => {
    const applyCombatState = vi.fn();
    showRoom({ 20: 27 });
    renderHook(() => useRoomCombatState(20, applyCombatState));
    act(() => void queueOfflineOperation(queuedDetails));
    showRoom({ 20: 20 });
    expect(applyCombatState).not.toHaveBeenCalled();

    act(() => void clearOfflineQueue());
    expect(applyCombatState).toHaveBeenCalledExactlyOnceWith(buildCombat(20));
  });

  it("зміна хітів звіра перечитує форму", () => {
    const reload = vi.fn();
    showRoom({ 20: 27 }, "5:11");
    renderHook(() => useRoomBeastHitPoints(20, reload));
    showRoom({ 20: 27 }, "5:4");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("у 3D-світі до листа доходять і початок, і кінець концентрації", () => {
    const follow = vi.fn();
    const world = { isOpen: true, hasFullEffects: false };
    showConcentration(7, world);
    renderHook(() => useRoomConcentration(20, follow));
    showConcentration(8, world);
    showConcentration(null, world);
    expect(follow.mock.calls).toEqual([[8, 7], [null, 8]]);
  });

  it("у пласкій кімнаті концентрацію відкритого листа ніщо не чіпає", () => {
    const follow = vi.fn();
    showConcentration(7, null);
    renderHook(() => useRoomConcentration(20, follow));
    showConcentration(8, null);
    showConcentration(null, null);
    expect(follow).not.toHaveBeenCalled();
  });
});

describe("концентрація з кімнати на листі", () => {
  const spell = (spellId: number, name: string) => ({ spellId, name, engName: name, hasConcentration: "так" });
  const hold = (spellId: number | null) => followRoomConcentration({ persId: 20, effects: [], persSpells: [{ spell: spell(7, "Стіна вогню") }, { spell: spell(8, "Промінь") }] } as unknown as PersWithRelations, spellId, null);
  const describeHeld = (pers: PersWithRelations) => findConcentration(pers)?.spell?.name ?? null;

  it("майстер чаклує за героя: лист показує закляття з назвою, а попереднє закінчує", () => {
    expect(describeHeld(hold(7))).toBe("Стіна вогню");
    expect(describeHeld(followRoomConcentration(hold(7), 8, 7))).toBe("Промінь");
    expect(describeHeld(followRoomConcentration(hold(7), 99, 7))).toBe("Заклинання");
  });

  it("запізнілий кінець старого закляття не гасить щойно накладеного, а відлуння власного чаклування нічого не міняє", () => {
    const held = hold(8);
    expect(followRoomConcentration(held, null, 7)).toBe(held);
    expect(followRoomConcentration(held, 8, null)).toBe(held);
    expect(describeHeld(followRoomConcentration(held, null, 8))).toBeNull();
  });
});
