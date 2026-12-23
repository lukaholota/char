// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useRoomBeastHitPoints, useRoomCombatState } from "@/lib/components/game/useRoomHeroState";
import { clearOfflineQueue, queueOfflineOperation } from "@/lib/offline/queue";
import type { OfflineOperation } from "@/lib/offline/operations";
import type { GameSessionView } from "@/server/db/game-sessions";

const buildCombat = (currentHp: number) => ({ currentHp, maxHp: 30, tempHp: 0, deathSaveSuccesses: 0, deathSaveFailures: 0, isDead: false, heroicInspirationCount: 0, canStackHeroicInspiration: false });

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
});
