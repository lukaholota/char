// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

import { buildPendingRollMeta, buildRollOutcome, buildWeaponRollContext, type DiceRollOutcome } from "@/lib/components/dice/roll-contexts";
import { DiceRollPanel } from "@/lib/components/dice/DiceRollPanel";
import { addSituationalDie, applyRollModifiers, NO_ROLL_MODIFIERS } from "@/lib/components/dice/RollModifiers";
import { buildActionGameRoll } from "@/lib/components/game/build-game-roll";
import { findGameRollProblem } from "@/rules/game-roll";
import type { DiceRollAction } from "@/lib/stores/diceUIStore";
import { buildCriticalDamageAction, pickDamageAfterAttack, useAutoDamageAfterAttack, useCloseTrayAfterRoll } from "@/lib/components/dice/useAutoDamage";
import { clearRollVerdict, settleRollVerdict, watchRollVerdict } from "@/lib/components/game/roll-verdict";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import type { GameRollEventView } from "@/server/db/game-roll-events";

const sword = buildWeaponRollContext({ weaponName: "Меч", attackBonus: 5, damageBonus: 3, damageDice: "1к8+1к6", damageExtraDice: [{ sides: 4, sign: -1, label: "Слабкість" }] });
const [attackAction, damageAction] = sword.actions;
const attackOutcome = (baseValue: number): DiceRollOutcome => ({ actionKey: "attack", label: "Атака", bonus: 5, d20Mode: "NORMAL", mainDiceCount: 1, extraDice: [], dieValues: [baseValue], extraValues: [], baseValue, total: baseValue + 5 });
const damageOutcome: DiceRollOutcome = { actionKey: "damage", label: "Шкода", bonus: 3, d20Mode: null, mainDiceCount: 1, extraDice: [], dieValues: [6], extraValues: [], baseValue: 6, total: 9 };
const verdict = (isHit: boolean | null) => ({ target: { name: "Гоблін", kind: "attack", isHit } }) as unknown as GameRollEventView;

describe("шкода після атаки", () => {
  afterEach(cleanup);

  it("на натуральній 20 подвоює кубики шкоди, але не бонус і не штрафні кубики", () => {
    const critical = buildCriticalDamageAction(damageAction);
    expect(critical).toMatchObject({ label: "Шкода", count: 2, sides: 8, bonus: 3 });
    expect(critical.key).not.toBe(damageAction.key);
    expect(critical.extraDice?.map((die) => `${die.sign}к${die.sides}`)).toEqual(["1к6", "-1к4", "1к6"]);
  });

  it("натуральна 1 шкоди не кидає, звичайне влучання кидає саму дію шкоди", () => {
    expect(pickDamageAfterAttack(sword, attackOutcome(1))).toBeNull();
    expect(pickDamageAfterAttack(sword, attackOutcome(12))).toBe(damageAction);
    expect(pickDamageAfterAttack(sword, attackOutcome(20))?.count).toBe(2);
  });

  it("кампанія з подвоєнням суми лишає кубики, а сума кидка й сервера — удвічі", () => {
    const critical = buildCriticalDamageAction(damageAction, "TOTAL");
    expect(critical).toMatchObject({ count: 1, critical: "TOTAL", extraDice: damageAction.extraDice });
    const published = rollPublished(critical, [5, 4, 2]);
    expect(published.total).toBe((5 + 4 - 2 + 3) * 2);
    expect(findGameRollProblem(published)).toBeNull();
    expect(findGameRollProblem({ ...published, total: 10 })).toBe("total does not match dice");
  });

  it("крит із дванадцятьма ситуативними кубиками сервер приймає", () => {
    let modifiers = NO_ROLL_MODIFIERS;
    for (let i = 0; i < 12; i++) modifiers = addSituationalDie(modifiers, 6, 1);
    const critical = buildCriticalDamageAction(applyRollModifiers(damageAction, modifiers));
    const published = rollPublished(critical, Array.from({ length: 40 }, () => 3));
    expect(published).toMatchObject({ critical: "DICE" });
    expect(published.extra).toHaveLength(27);
    expect(findGameRollProblem(published)).toBeNull();
  });

  it("тап «Шкода» після натуральної 20 кидає критичну шкоду", () => {
    const onRoll = vi.fn();
    render(<DiceRollPanel context={sword} activeActionKey={attackAction.key} isReady isRolling={false} outcome={attackOutcome(20)} isSecret={false} onRoll={onRoll} />);
    fireEvent.click(screen.getByRole("button", { name: /Шкода.*критична/ }));
    expect(onRoll).toHaveBeenCalledWith(expect.objectContaining({ count: 2, critical: "DICE" }), "NORMAL");
  });

  it("÷2, обране на екрані атаки, йде в шкоду з першого тапу, а атаки не чіпає", () => {
    const onRoll = vi.fn();
    render(<DiceRollPanel context={sword} activeActionKey={attackAction.key} isReady isRolling={false} outcome={null} isSecret={false} onRoll={onRoll} />);
    fireEvent.click(screen.getByRole("button", { name: "÷2" }));
    fireEvent.click(screen.getByRole("button", { name: "Кинути" }));
    expect(onRoll.mock.lastCall?.[0]).not.toHaveProperty("damageMultiplier");
    fireEvent.click(screen.getByRole("button", { name: /^Шкода/ }));
    expect(onRoll.mock.lastCall?.[0]).toMatchObject({ key: damageAction.key, damageMultiplier: 0.5 });
  });
});

function rollPublished(action: DiceRollAction, values: number[]) {
  const outcome = buildRollOutcome(buildPendingRollMeta(action, "NORMAL"), values);
  return buildActionGameRoll({ context: sword, action, d20Mode: "NORMAL" }, outcome).roll;
}

describe("лоток у кімнаті", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameSessionStore.setState({ active: { id: 1, name: "Кімната" } });
    clearRollVerdict();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useGameSessionStore.setState({ active: null });
  });

  const renderAttack = (baseValue: number, isAuto = true) => {
    const rollDamage = vi.fn();
    renderHook(() => useAutoDamageAfterAttack({ context: sword, activeAction: attackAction, outcome: attackOutcome(baseValue), isRolling: false }, rollDamage, isAuto));
    return rollDamage;
  };

  it("кидає шкоду, щойно кімната підтвердила влучання", async () => {
    watchRollVerdict("hit");
    const rollDamage = renderAttack(14);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(rollDamage).not.toHaveBeenCalled();
    settleRollVerdict("hit", verdict(true));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(rollDamage).toHaveBeenCalledWith(damageAction);
  });

  it("÷2 з екрана атаки доходить і до шкоди, яка летить сама, а бонус атаки — ні", async () => {
    const onRoll = vi.fn();
    const panel = (outcome: DiceRollOutcome | null) => <DiceRollPanel context={sword} activeActionKey={attackAction.key} isReady isRolling={false} outcome={outcome} isSecret={false} onRoll={onRoll} />;
    const { rerender } = render(panel(null));
    fireEvent.click(screen.getByRole("button", { name: "÷2" }));
    fireEvent.click(screen.getByRole("button", { name: /^Модифікатори кидка/ }));
    fireEvent.click(screen.getByRole("button", { name: "Збільшити бонус" }));
    rerender(panel(attackOutcome(14)));
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(onRoll).toHaveBeenCalledWith(expect.objectContaining({ key: damageAction.key, bonus: damageAction.bonus, damageMultiplier: 0.5 }), "NORMAL");
  });

  it("промах, мовчання кімнати чи вимкнений перемикач шкоди не кидають", async () => {
    watchRollVerdict("miss");
    const onMiss = renderAttack(14);
    settleRollVerdict("miss", verdict(false));
    watchRollVerdict("silent");
    const onSilence = renderAttack(15);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    clearRollVerdict();
    const whenOff = renderAttack(16, false);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect([onMiss, onSilence, whenOff].map((roll) => roll.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it("без цілі кидає шкоду після паузи, щоб гравець побачив атаку", async () => {
    const rollDamage = renderAttack(9);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(rollDamage).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(rollDamage).toHaveBeenCalledTimes(1);
  });

  it("швидке закриття не чіпає лоток, якого гравець торкнувся", async () => {
    const close = vi.fn();
    useDiceUIStore.setState({ close });
    const tray = document.createElement("section");
    tray.setAttribute("data-dice-tray", "");
    document.body.append(tray);
    const { rerender } = renderHook(({ outcome }) => useCloseTrayAfterRoll({ context: sword, activeAction: damageAction, outcome, isRolling: false }, true), { initialProps: { outcome: damageOutcome } });
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(close).toHaveBeenCalledTimes(1);
    rerender({ outcome: { ...damageOutcome, total: 10 } });
    tray.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(close).toHaveBeenCalledTimes(1);
    tray.remove();
  });

  const renderQuickClose = (outcome: DiceRollOutcome, isQuick = true) => {
    const close = vi.fn();
    useDiceUIStore.setState({ close });
    renderHook(() => useCloseTrayAfterRoll({ context: sword, activeAction: outcome.actionKey === "attack" ? attackAction : damageAction, outcome, isRolling: false }, isQuick));
    return close;
  };

  it("вимкнене закриття лишає лоток відкритим і після атаки, і після шкоди", async () => {
    const afterAttack = renderQuickClose(attackOutcome(1), false);
    const afterDamage = renderQuickClose(damageOutcome, false);
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(afterAttack).not.toHaveBeenCalled();
    expect(afterDamage).not.toHaveBeenCalled();
  });

  it("швидке закриття: шкода зникає за секунду", async () => {
    const close = renderQuickClose(damageOutcome);
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(close).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("швидке закриття: атака, за якою полетить шкода, чекає шкоди, а промах закривається за секунду після вердикту", async () => {
    watchRollVerdict("hit");
    const hitClose = renderQuickClose(attackOutcome(14));
    settleRollVerdict("hit", verdict(true));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(hitClose).not.toHaveBeenCalled();
    cleanup();

    watchRollVerdict("miss");
    const missClose = renderQuickClose(attackOutcome(14));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(missClose).not.toHaveBeenCalled();
    settleRollVerdict("miss", verdict(false));
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(missClose).toHaveBeenCalledTimes(1);
  });

  it("швидке закриття поза кімнатою лишає атаку відкритою для шкоди, а натуральну 1 закриває", async () => {
    useGameSessionStore.setState({ active: null });
    const attackClose = renderQuickClose(attackOutcome(14));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(attackClose).not.toHaveBeenCalled();
    cleanup();

    const fumbleClose = renderQuickClose(attackOutcome(1));
    await act(() => vi.advanceTimersByTimeAsync(1100));
    expect(fumbleClose).toHaveBeenCalledTimes(1);
  });
});
