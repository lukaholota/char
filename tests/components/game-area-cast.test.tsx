// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { showSheetPers, useSheetPersStore } from "@/lib/stores/sheetPersStore";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});
const mocks = vi.hoisted(() => ({ findZoneForm: vi.fn(), listAreaSpellsAction: vi.fn(), undoSaveDamageAction: vi.fn(), publishGameRoll: vi.fn(), toastInfo: vi.fn() }));
vi.mock("@/lib/components/game/zone-orders", async (load) => ({ ...(await load<object>()), findZoneForm: mocks.findZoneForm }));
vi.mock("sonner", () => ({ toast: { info: mocks.toastInfo, error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/actions/game-area-spells", () => ({ listAreaSpellsAction: mocks.listAreaSpellsAction }));
vi.mock("@/lib/actions/game-sessions", () => ({ undoSaveDamageAction: mocks.undoSaveDamageAction, undoRollDamageAction: vi.fn() }));
vi.mock("@/lib/components/game/game-roll-publisher", async (load) => ({ ...(await load<object>()), publishGameRoll: mocks.publishGameRoll }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));

import { AreaPanel } from "@/components/games/AreaToolPanel";
import { GameRollEntry } from "@/components/games/GameRollEntry";
import { useRoomTabStore } from "@/components/games/room-tabs";
import { castOnArea, registerReadyMapBoard, startAreaCast, useAreaCastStore } from "@/lib/components/game/area-cast";
import { startBlessTargeting, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { openSpellCast } from "@/lib/components/game/open-spell-cast";
import { markOpenMapScene, openRoomRoll } from "@/lib/components/game/open-room-roll";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useDiceUIStore, type DiceRollContext } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { buildCreatureSpellRollContext } from "@/lib/components/dice/spell-roll-contexts";

const fireball: DiceRollContext = {
  title: "Вогняна куля",
  actions: [{ key: "damage", label: "Шкода", count: 8, sides: 6, bonus: 0, isD20: false }],
  targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" } },
};
const fireballArea = { name: "Вогняна куля", engName: "Fireball", shape: "circle", sizeFeet: 20, isKnown: true };

function enterRoom() {
  useGameSessionStore.setState({ active: { id: 1, name: "Кімната" }, visibilityBySession: {}, targetCreatureBySession: {} });
  resetLiveSession(1);
  useGameSessionLiveStore.setState({ view: { id: 1, myRole: "PLAYER", members: [], creatures: [] } as unknown as GameSessionView });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listAreaSpellsAction.mockResolvedValue({ ok: true, value: { ruleset: "RULES_2014", spells: [fireballArea] } });
  useRoomTabStore.setState({ tab: "hero", sideTab: "hero", isSideFolded: false });
});
afterEach(() => {
  cleanup();
  useDiceUIStore.getState().close();
  useAreaCastStore.setState({ cast: null });
  useMapTargetingStore.setState({ targeting: null });
  useGameSessionStore.setState({ active: null, visibilityBySession: {}, targetCreatureBySession: {} });
  resetLiveSession(null);
});

describe("каст заклинання з областю", () => {
  it("стіна без власної 3D-форми лягає лінією на пласку мапу, а відкритий світ переважає своєю", async () => {
    const wall = { name: "Стіна вогню", engName: "Wall of Fire", shape: "line", sizeFeet: 60, isKnown: true, isFlatOnly: true };
    mocks.listAreaSpellsAction.mockResolvedValue({ ok: true, value: { ruleset: "RULES_2014", spells: [wall] } });
    enterRoom();
    useGameSessionStore.setState({ active: { id: 8, name: "Кімната" } });
    resetLiveSession(8);
    useGameSessionLiveStore.setState({ view: { id: 8, myRole: "PLAYER", members: [], creatures: [] } as unknown as GameSessionView });
    const unregister = registerReadyMapBoard(8, true);
    const roll: DiceRollContext = { ...fireball, title: "Стіна вогню", targetSave: { ...fireball.targetSave!, spell: { engName: "Wall of Fire", level: 4, ruleset: "RULES_2014" } } };

    expect(await startAreaCast(roll)).toBe(true);
    expect(useAreaCastStore.getState().cast!.area).toMatchObject({ shape: "line", sizeFeet: 60 });

    mocks.findZoneForm.mockReturnValueOnce({ shape: "circle", sizeFeet: 25 });
    expect(await startAreaCast({ ...roll, worldCue: { sceneId: 9, from: null, spell: "Wall of Fire" } as never })).toBe(true);
    expect(useAreaCastStore.getState().cast!.area).toMatchObject({ shape: "circle", sizeFeet: 25 });
    unregister();
  });

  it("без мапи кімнати кидок відкривається одразу, як раніше", async () => {
    enterRoom();
    openRoomRoll(fireball);
    expect(useDiceUIStore.getState().rollContext).toEqual(fireball);
    expect(useAreaCastStore.getState().cast).toBeNull();
  });

  it("з мапою перемикає на неї й чекає зону, а «Накласти» кидає шкоду для істот у зоні", async () => {
    enterRoom();
    const unregister = registerReadyMapBoard(1, true);
    expect(await startAreaCast(fireball)).toBe(true);
    expect(useDiceUIStore.getState().isOpen).toBe(false);
    expect(useRoomTabStore.getState().tab).toBe("map");
    const cast = useAreaCastStore.getState().cast!;
    expect(cast).toMatchObject({ sessionId: 1, area: { name: "Вогняна куля", shape: "circle", sizeFeet: 20 }, isPlaced: false });

    castOnArea(cast, { creatureIds: [3, 4], persIds: [7] });
    expect(useAreaCastStore.getState().cast).toBeNull();
    expect(useDiceUIStore.getState().rollContext).toMatchObject({ title: "Вогняна куля", areaTargets: { creatureIds: [3, 4], persIds: [7] }, autoRollKey: "damage" });
    unregister();
  });

  it("«Павутиння» без кидка просить місце, а стіл отримує закляття з зоною й тими, хто в ній", async () => {
    mocks.listAreaSpellsAction.mockResolvedValue({ ok: true, value: { ruleset: "RULES_2014", spells: [{ name: "Павутиння", engName: "Web", shape: "square", sizeFeet: 20, isKnown: true }] } });
    enterRoom();
    useSheetPersStore.setState({ pers: { persId: 31 } } as never);
    useGameSessionLiveStore.setState({ view: { id: 1, myRole: "PLAYER", myPersId: 31, members: [{ persId: 31 }], creatures: [] } as unknown as GameSessionView });
    const leave = [registerReadyMapBoard(1, true), markOpenMapScene(9)];
    const [giveBack, keep] = [vi.fn(), vi.fn()];
    openSpellCast({ engName: "Web", name: "Павутиння", ruleset: "RULES_2014", slotLabel: null, slotLevel: 2, spending: { giveBack, keep } }, null);
    await waitFor(() => expect(useAreaCastStore.getState().cast).toMatchObject({ area: { shape: "square", sizeFeet: 20 } }));
    expect([keep.mock.calls.length, mocks.publishGameRoll.mock.calls.length]).toEqual([0, 0]);

    const area = { shape: "square" as const, sizeFeet: 20, origin: { x: 0.5, y: 0.5 }, angle: 0, label: null };
    castOnArea(useAreaCastStore.getState().cast!, { creatureIds: [3], persIds: [] }, area);
    expect(keep).toHaveBeenCalledOnce();
    expect(mocks.publishGameRoll.mock.calls[0][1]).toMatchObject({ roll: { worldCue: { sceneId: 9, spell: "Web", area } }, castTargets: { creatureIds: [3], persIds: [] } });
    leave.forEach((release) => release());
  });

  it("зону бере з книги героя, чий лист відкрито: у сусіднього героя свій розмір і своя памʼять", async () => {
    enterRoom();
    useGameSessionStore.setState({ active: { id: 2, name: "Кімната" } });
    resetLiveSession(2);
    useGameSessionLiveStore.setState({ view: { id: 2, myRole: "PLAYER", myUserId: 1, members: [{ userId: 1, persId: 14 }, { userId: 1, persId: 16 }, { userId: 2, persId: 15 }], creatures: [] } as unknown as GameSessionView });
    mocks.listAreaSpellsAction.mockImplementation(async (_sessionId, persId) => ({ ok: true, value: { ruleset: persId === 16 ? "RULES_2024" : "RULES_2014", spells: [{ ...fireballArea, sizeFeet: persId ?? 5 }] } }));
    const unregister = registerReadyMapBoard(2, true);
    const findSizeFor = async (persId: number) => {
      showSheetPers({ persId, name: "Герой" });
      expect(await startAreaCast({ ...fireball, targetSave: { ...fireball.targetSave!, spell: { engName: "Fireball", level: 3, ruleset: persId === 16 ? "RULES_2024" : "RULES_2014" } } })).toBe(true);
      return useAreaCastStore.getState().cast!.area.sizeFeet;
    };
    expect(await findSizeFor(14)).toBe(14);
    expect(await findSizeFor(16)).toBe(16);
    expect(await findSizeFor(14)).toBe(14);
    expect(await findSizeFor(15)).toBe(5);
    expect(mocks.listAreaSpellsAction.mock.calls).toEqual([[2, 14], [2, 16], [2, undefined]]);
    useSheetPersStore.setState({ pers: null });
    unregister();
  });

  it("нова зона знімає незавершений вибір цілі", async () => {
    enterRoom();
    const unregister = registerReadyMapBoard(1, true);
    expect(startBlessTargeting("Благословення", 1)).toBe(true);
    openRoomRoll(fireball);
    await waitFor(() => expect(useAreaCastStore.getState().cast).not.toBeNull());
    expect(useMapTargetingStore.getState().targeting).toBeNull();
    unregister();
  });

  it("мапа без сітки зони не ставить: кидок піде звичайним прицілюванням по токену, а підказка каже чому", async () => {
    enterRoom();
    const unregister = registerReadyMapBoard(1, false);
    expect(await startAreaCast(fireball)).toBe(false);
    openRoomRoll(fireball);
    await waitFor(() => expect(mocks.toastInfo).toHaveBeenCalledWith(expect.stringContaining("«Вогняна куля»: на мапі без сітки"), expect.anything()));
    openRoomRoll({ ...fireball, targetSave: undefined });
    await Promise.resolve();
    expect(mocks.toastInfo).toHaveBeenCalledTimes(1);
    unregister();
  });

  it("заклинання без області чи без ряткидка не просить зону", async () => {
    enterRoom();
    const unregister = registerReadyMapBoard(1, true);
    const mindSpike = { ...fireball, targetSave: { ...fireball.targetSave!, spell: { engName: "Mind Spike", level: 2, ruleset: "RULES_2014" as const } } };
    expect(await startAreaCast(mindSpike)).toBe(false);
    expect(await startAreaCast({ ...fireball, targetSave: undefined })).toBe(false);
    expect(useAreaCastStore.getState().cast).toBeNull();
    unregister();
  });

  it("заклинання істоти зі статблоку ставить зону так само, як із листа", async () => {
    enterRoom();
    const unregister = registerReadyMapBoard(1, true);
    const plan = { attack: false, save: "DEX" as const, rolls: [{ key: "damage", label: "Шкода", count: 8, sides: 6, bonus: 0 }] };
    openRoomRoll(buildCreatureSpellRollContext({ creatureName: "Маг", spellName: "Вогнекуля", plan, attackBonus: 6, saveDC: 14, spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" }, pressedKey: "damage" }));
    await waitFor(() => expect(useAreaCastStore.getState().cast).toMatchObject({ area: { shape: "circle", sizeFeet: 20 }, roll: { title: "Маг", isCreatureRoll: true } }));
    unregister();
  });

  it("подих зі статблоку бере зону з дії, без списку заклинань", async () => {
    enterRoom();
    const unregister = registerReadyMapBoard(1, true);
    const breath = { ...fireball, title: "Червоний дракон", isCreatureRoll: true, targetSave: { abilityName: "Спритності", dc: 21, effect: { ability: "DEX" as const, damageType: "fire" as const, isHalfOnSave: true } }, targetArea: { label: "Вогняний подих", shape: "cone" as const, sizeFeet: 60 } };
    expect(await startAreaCast(breath)).toBe(true);
    expect(useAreaCastStore.getState().cast?.area).toEqual({ name: "Вогняний подих", shape: "cone", sizeFeet: 60 });
    expect(mocks.listAreaSpellsAction).not.toHaveBeenCalled();
    unregister();
  });

  it("панель зони зачіпає всіх у зоні, і своїх, а дотик по імені виключає ціль", () => {
    const onCast = vi.fn();
    const onToggle = vi.fn();
    const at = { x: 0.5, y: 0.5 };
    const targets = [{ key: "c3", name: "Гоблін 1", position: at, cells: 1, creatureId: 3 }, { key: "p7", name: "Тарн", position: at, cells: 1, persId: 7 }];
    const draft = { id: null, canEdit: true, placement: { shape: "circle" as const, sizeFeet: 20, label: "Вогняна куля", origin: { x: 0.5, y: 0.5 }, angle: 0 } };
    render(
      <AreaPanel sessionId={1} hasGrid isGm={false} draft={draft} targets={targets} savedCount={0} onStart={vi.fn()} onChange={vi.fn()} onShare={vi.fn()} onRemove={vi.fn()} onDone={vi.fn()} onClose={vi.fn()} cast={{ save: "ряткидок Спритності СК 15", skippedKeys: ["c3"], onToggle, onCast }} />,
    );
    expect(screen.getByText(/і вороги, і свої — свій ряткидок Спритності СК 15/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Показати всім" })).toBeNull();
    fireEvent.click(screen.getByText("Гоблін 1"));
    expect(onToggle).toHaveBeenCalledWith("c3");
    fireEvent.click(screen.getByRole("button", { name: "Накласти (1)" }));
    expect(onCast).toHaveBeenCalledOnce();
  });
});

describe("ряткидки цілей у журналі", () => {
  const roll = { d20Mode: null, modeSources: [], groups: [{ sides: 6, values: [6, 6, 6] }], extra: [], bonus: 0, total: 18, check: null };
  const gmRow = { d20: [12], mode: "NORMAL" as const, bonus: 2, dice: [], total: 14, isAutoFail: false, hitPointsBefore: 20, hitPointsAfter: 16, canUndo: true };
  const event: GameRollEventView = {
    seq: 9, authorUserId: 7, authorName: "Оксана", persName: "Тарн", avatarUrl: null, source: "CHARACTER", visibility: "PUBLIC", label: "Вогняна куля · Шкода", roll, total: 18,
    rolledAt: "2026-11-07T10:00:00.000Z", createdAt: "2026-11-07T10:00:00.000Z", target: null,
    saves: { ability: "DEX", dc: 15, damageType: "fire", rows: [{ name: "Гоблін 1", persId: null, isSaved: false, damage: 18, defenses: [], gm: null }, { name: "Огр", persId: null, isSaved: true, damage: 4, defenses: [{ damageType: "FIRE", defense: "resistant" }], gm: null }] },
  };

  it("гравець бачить успіх чи провал, шкоду й опір кожної цілі, без кидка й хітів", () => {
    render(<ol><GameRollEntry event={event} isMine isNew={false} /></ol>);
    const rows = screen.getAllByRole("listitem").filter((item) => item.closest("ul"));
    expect(rows.map((row) => row.textContent)).toEqual(["→ Гоблін 1провал−18", "→ Огруспіх−4опір (вогняна)"]);
    expect(screen.queryByText(/к20/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Скасувати/ })).toBeNull();
  });

  it("гравець бачить «скасовано» саме на поверненому рядку", () => {
    const [goblin, ogre] = event.saves!.rows;
    render(<ol><GameRollEntry event={{ ...event, saves: { ...event.saves!, rows: [goblin, { ...ogre, isUndone: true }] } }} isMine isNew={false} /></ol>);
    expect(screen.getAllByText("скасовано").map((mark) => mark.closest("li")!.textContent)).toEqual(["→ Огруспіх−4скасованоопір (вогняна)"]);
  });

  it("майстер бачить кидок і хіти та скасовує шкоду одного рядка", async () => {
    enterRoom();
    const forGm = { ...event, saves: { ...event.saves!, rows: [{ ...event.saves!.rows[0], gm: { ...gmRow, hitPointsAfter: 2 } }, { ...event.saves!.rows[1], gm: gmRow }] } };
    mocks.undoSaveDamageAction.mockResolvedValue({ ok: true, value: forGm });
    render(<ol><GameRollEntry event={forGm} isMine={false} isNew={false} /></ol>);
    expect(screen.getByText("к20 12 +2 = 14 · хіти 20 → 16")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Скасувати шкоду: Огр" }));
    await waitFor(() => expect(mocks.undoSaveDamageAction).toHaveBeenCalledWith(1, 9, 1));
  });

  it("гравець, чий герой у зоні, знімає свою шкоду з листа один раз", () => {
    enterRoom();
    useGameSessionLiveStore.setState({ view: { id: 1, myRole: "PLAYER", myPersId: 7, myPersIds: [7], members: [], creatures: [] } as unknown as GameSessionView });
    const withHero = { ...event, saves: { ...event.saves!, rows: [...event.saves!.rows, { name: "Тарн", persId: 7, isSaved: false, damage: 18, defenses: [], gm: null }, { name: "Віра", persId: 8, isSaved: false, damage: 18, defenses: [], gm: null }] } };
    render(<ol><GameRollEntry event={withHero} isMine={false} isNew={false} /></ol>);
    const buttons = screen.getAllByRole("button", { name: "Зняти 18 хітів з листа" });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(screen.getByRole("button", { name: "Знято 18 з листа" })).toHaveProperty("disabled", true);
  });
});
