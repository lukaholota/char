// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

/// Сервер тестів: лічить те саме, що лист, і памʼятає порядок звернень.
const server = vi.hoisted(() => {
  const state = { slots: [] as number[], pact: 0, points: 0, uses: 1, calls: [] as string[], refusal: null as string | null, isDown: false };
  const answer = <T,>(call: string, change: () => T) => {
    state.calls.push(call);
    if (state.isDown) return Promise.reject(new Error("немає мережі"));
    return Promise.resolve(state.refusal ? { success: false as const, error: state.refusal } : { success: true as const, ...change() });
  };
  const moveSlot = (level: number, by: number) => ({ currentSpellSlots: (state.slots = state.slots.map((value, index) => (index === level - 1 ? value + by : value))) });
  return {
    state,
    spendSpellSlot: vi.fn((_persId: number, level: number) => answer(`spend-${level}`, () => moveSlot(level, -1))),
    restoreSpellSlot: vi.fn((_persId: number, level: number) => answer(`restore-${level}`, () => moveSlot(level, 1))),
    spendPactSlot: vi.fn(() => answer("spend-pact", () => ({ currentPactSlots: (state.pact -= 1) }))),
    restorePactSlot: vi.fn(() => answer("restore-pact", () => ({ currentPactSlots: (state.pact += 1) }))),
    changeSpellPoints: vi.fn((_persId: number, amount: number) => answer(`points ${amount}`, () => ({ spellPointsSpent: (state.points += amount) }))),
    spendFeatureUse: vi.fn(() => answer("spend-use", () => ({ usesRemaining: (state.uses -= 1) }))),
    restoreFeatureUse: vi.fn(() => answer("restore-use", () => ({ usesRemaining: (state.uses += 1) }))),
  };
});
const mocks = vi.hoisted(() => ({ listAreaSpellsAction: vi.fn(), blessRoomTargetsAction: vi.fn(), toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/actions/spell-actions", () => ({ removeSpellFromPers: vi.fn(), setSpellPrepared: vi.fn(), updateSpellBadgeForPers: vi.fn() }));
vi.mock("@/lib/actions/spell-slots", () => ({ spendSpellSlot: server.spendSpellSlot, restoreSpellSlot: server.restoreSpellSlot, spendPactSlot: server.spendPactSlot, restorePactSlot: server.restorePactSlot, changeSpellPoints: server.changeSpellPoints }));
vi.mock("@/lib/actions/feature-uses", () => ({ spendFeatureUse: server.spendFeatureUse, restoreFeatureUse: server.restoreFeatureUse, setFeatureActive: vi.fn() }));
vi.mock("@/lib/actions/game-area-spells", () => ({ listAreaSpellsAction: mocks.listAreaSpellsAction }));
vi.mock("@/lib/actions/game-sessions", () => ({ blessRoomTargetsAction: mocks.blessRoomTargetsAction }));
vi.mock("@/lib/components/characterSheet/AddSpellDialog", () => ({ default: () => null }));

import MagicSlide from "@/lib/components/characterSheet/slides/MagicSlide";
import { SheetStatesProvider } from "@/lib/components/characterSheet/states/SheetStatesContext";
import type { SheetStatesControl } from "@/lib/components/characterSheet/states/useSheetStates";
import { cancelAreaCast, castOnArea, registerReadyMapBoard, useAreaCastStore } from "@/lib/components/game/area-cast";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { cancelMapTargeting, confirmBlessing, confirmMapTargets, pickMapTarget, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { cancelLeapCast, keepLeapCast, useLeapCastStore } from "@/lib/components/game/leap-cast";
import { markOpenWorldScene } from "@/lib/components/game/open-room-roll";
import { cancelSummonCast, holdSummonCast, useSummonCastStore } from "@/lib/components/game/summon-cast";
import { useAimReturnOnLeave } from "@/lib/components/game/useAimReturnOnLeave";
import { clearOfflineQueue, readOfflineQueue } from "@/lib/offline/queue";
import { applyQueuedOperationsToSheet } from "@/lib/offline/sheet-state";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";

type Edition = "RULES_2014" | "RULES_2024";
const EDITIONS: Edition[] = ["RULES_2014", "RULES_2024"];
const view = { id: 1, myRole: "PLAYER", myPersId: 7, myPersIds: [7], members: [], creatures: [{ id: 3, label: "Гоблін 1" }] } as unknown as GameSessionView;

const onSpellCast = vi.fn();
const buildPersSpell = (ruleset: Edition, spellId: number, engName: string, level: number) => ({
  persSpellId: spellId, spellId, isPrepared: true, badgeText: "Клас", excludeFromPreparedCount: false, excludeFromKnownCount: false,
  spell: { spellId, name: engName, engName, level, ruleset, castingTime: "1 дія", range: "120 футів" },
});
const nameIn = (ruleset: Edition, name: string) => (ruleset === "RULES_2024" ? `${name}_2024` : name);
const buildCaster = (ruleset: Edition, className: "WIZARD" | "WARLOCK" = "WIZARD") => ({
  persId: 7, ruleset, level: 5, str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 16,
  currentSpellSlots: className === "WIZARD" ? [4, 3, 2, 0, 0, 0, 0, 0, 0] : Array(9).fill(0),
  currentPactSlots: className === "WARLOCK" ? 2 : 0,
  class: { name: nameIn(ruleset, className), primaryCastingStat: className === "WIZARD" ? "INT" : "CHA", spellcastingType: className === "WIZARD" ? "FULL" : "PACT" },
  subclass: null, race: { name: nameIn(ruleset, "HUMAN") }, feats: [], multiclasses: [],
  persSpells: [buildPersSpell(ruleset, 1, "Scorching Ray", 2), buildPersSpell(ruleset, 2, "Fireball", 3), buildPersSpell(ruleset, 3, "Bless", 1), buildPersSpell(ruleset, 4, "Fire Bolt", 0), buildPersSpell(ruleset, 5, "Find Familiar", 1), buildPersSpell(ruleset, 6, "Misty Step", 2), buildPersSpell(ruleset, 7, "Mage Armor", 1)],
}) as unknown as PersWithRelations;

/// «Посвячений у магію»: Благословення раз на відпочинок без слоту.
const buildInitiate = () => {
  const caster = buildCaster("RULES_2014");
  const feature = { featureId: 900, name: "Посвячений у магію", usesCount: 1, usesCountSpecial: null, usesCountDependsOnProficiencyBonus: false, limitedUsesPer: "LONG_REST" };
  return {
    ...caster,
    persSpells: caster.persSpells.map((known) => (known.spell.engName === "Bless" ? { ...known, origin: "FEAT", sourceName: "MAGIC_INITIATE", badgeText: "Посвячений у магію", excludeFromPreparedCount: true } : known)),
    feats: [{ feat: { name: "MAGIC_INITIATE" }, choices: [{ choiceOption: { features: [{ feature }] } }] }],
    features: [{ featureId: 900, usesRemaining: null }],
  } as unknown as PersWithRelations;
};

function openSheet(pers: PersWithRelations) {
  server.state.slots = [...((pers.currentSpellSlots as number[]) ?? [])];
  server.state.pact = pers.currentPactSlots ?? 0;
  return render(
    <SheetStatesProvider control={{ onSpellCast, pers, isReadOnly: false } as unknown as SheetStatesControl}>
      <MagicSlide pers={pers} spellcastingSources={[]} onPersUpdate={vi.fn()} />
    </SheetStatesProvider>,
  );
}

async function castWith(spellName: string, slotName: RegExp) {
  const trigger = screen.getByRole("button", { name: `Накласти «${spellName}»` });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "touch" });
  fireEvent.click(trigger, { detail: 1 });
  fireEvent.click(await screen.findByRole("menuitem", { name: slotName }));
}

const readSlots = (level: number) => screen.getAllByTitle("Натисніть, щоб керувати слотами").find((button) => button.textContent?.startsWith(`${level}-й`))?.textContent;
const aimWith = async (spellName: string, slotName: RegExp) => {
  await castWith(spellName, slotName);
  await waitFor(() => expect(readTargeting() ?? useAreaCastStore.getState().cast).not.toBeNull());
};
const cancelAim = async () => {
  act(() => cancelMapTargeting());
  await settle();
};
const listReturnToasts = () => mocks.toast.info.mock.calls.flat().filter((text) => String(text).endsWith("повернуто"));
const readTargeting = () => useMapTargetingStore.getState().targeting;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

let leaveMap: () => void;
beforeEach(() => {
  Object.assign(server.state, { points: 0, uses: 1, calls: [], refusal: null, isDown: false });
  mocks.listAreaSpellsAction.mockResolvedValue({ ok: true, value: { spells: [{ name: "Вогняна куля", engName: "Fireball", shape: "circle", sizeFeet: 20, isKnown: true }] } });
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
  useSummonCastStore.setState({ cast: null });
  useLeapCastStore.setState({ cast: null });
  markOpenWorldScene(null);
  useGameSessionStore.setState({ active: null });
  resetLiveSession(null);
  vi.clearAllMocks();
});

describe.each(EDITIONS)("слот і приціл на мапі, %s", (ruleset) => {
  it("чаклування знімає слот у меню раз, а промінь у ціль нічого більше не міняє", async () => {
    openSheet(buildCaster(ruleset));
    await castWith("Scorching Ray", /2-го рівня/);
    await waitFor(() => expect(readTargeting()).not.toBeNull());
    pickMapTarget({ creatureId: 3 });
    act(() => confirmMapTargets(view));
    await settle();
    expect(useDiceUIStore.getState().rollContext).toMatchObject({ title: expect.stringContaining("Scorching Ray"), rollTarget: { creatureId: 3 } });
    expect(server.state.calls).toEqual(["spend-2"]);
    expect(readSlots(2)).toContain("2/3");
  });

  it("«Без цілі» — теж кидок", async () => {
    openSheet(buildCaster(ruleset));
    await castWith("Scorching Ray", /2-го рівня/);
    await waitFor(() => expect(readTargeting()).not.toBeNull());
    act(() => confirmMapTargets(view, []));
    await settle();
    expect(useDiceUIStore.getState().rollContext).toMatchObject({ rollTarget: null });
    expect(server.state.calls).toEqual(["spend-2"]);
  });

  it("поставлена зона — кидок", async () => {
    openSheet(buildCaster(ruleset));
    await castWith("Fireball", /3-го рівня/);
    await waitFor(() => expect(useAreaCastStore.getState().cast).not.toBeNull());
    act(() => castOnArea(useAreaCastStore.getState().cast!, { creatureIds: [3], persIds: [] }));
    await settle();
    expect(useDiceUIStore.getState().rollContext).toMatchObject({ areaTargets: { creatureIds: [3], persIds: [] } });
    expect(server.state.calls).toEqual(["spend-3"]);
  });

  it("скасований приціл повертає слот того самого рівня рівно раз", async () => {
    openSheet(buildCaster(ruleset));
    await aimWith("Scorching Ray", /3-го рівня/);
    await cancelAim();
    await cancelAim();
    expect(readTargeting()).toBeNull();
    expect(server.state.calls).toEqual(["spend-3", "restore-3"]);
    expect(readSlots(3)).toContain("2/2");
    expect(listReturnToasts()).toEqual(["Слот заклинань повернуто"]);
  });

  it("слот пакту теж", async () => {
    openSheet(buildCaster(ruleset, "WARLOCK"));
    await aimWith("Scorching Ray", /Слот пакту/);
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-pact", "restore-pact"]);
    expect(server.state.pact).toBe(2);
    expect(listReturnToasts()).toEqual(["Слот заклинань повернуто"]);
  });

  it("закрита зона повертає слот раз", async () => {
    openSheet(buildCaster(ruleset));
    await aimWith("Fireball", /3-го рівня/);
    act(() => { cancelAreaCast(); cancelAreaCast(); });
    await settle();
    expect(server.state.calls).toEqual(["spend-3", "restore-3"]);
  });

  it("новий приціл повертає слот попереднього, а не свій", async () => {
    openSheet(buildCaster(ruleset));
    await aimWith("Scorching Ray", /2-го рівня/);
    await castWith("Fireball", /3-го рівня/);
    await waitFor(() => expect(useAreaCastStore.getState().cast).not.toBeNull());
    await settle();
    expect(readTargeting()).toBeNull();
    expect(server.state.slots.slice(0, 3)).toEqual([4, 3, 1]);

    await castWith("Bless", /1-го рівня/);
    await waitFor(() => expect(readTargeting()).not.toBeNull());
    await settle();
    expect(useAreaCastStore.getState().cast).toBeNull();
    expect(server.state.slots.slice(0, 3)).toEqual([3, 3, 2]);
  });

  it("працює, коли слайд магії вже закрито", async () => {
    const { unmount } = openSheet(buildCaster(ruleset));
    await aimWith("Scorching Ray", /2-го рівня/);
    unmount();
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-2", "restore-2"]);
  });

  it("замовляння нічого не повертає", async () => {
    openSheet(buildCaster(ruleset));
    fireEvent.click(screen.getByRole("button", { name: /«Fire Bolt»/ }));
    await waitFor(() => expect(readTargeting()).not.toBeNull());
    await cancelAim();
    expect(server.state.calls).toEqual([]);
    expect(listReturnToasts()).toEqual([]);
  });
});

describe.each(EDITIONS)("концентрація й запис для столу чекають на кінець прицілу, %s", (ruleset) => {
  it("скасований приціл нової концентрації не починає, тож попередня триває", async () => {
    openSheet(buildCaster(ruleset));
    await aimWith("Scorching Ray", /2-го рівня/);
    await cancelAim();
    await aimWith("Fireball", /3-го рівня/);
    act(() => cancelAreaCast());
    await aimWith("Bless", /1-го рівня/);
    await cancelAim();
    expect(onSpellCast).not.toHaveBeenCalled();
  });

  it.each([["з ціллю", undefined], ["без цілі", []]])("кинутий промінь починає її раз, %s", async (_, picks) => {
    openSheet(buildCaster(ruleset));
    await aimWith("Scorching Ray", /2-го рівня/);
    pickMapTarget({ creatureId: 3 });
    act(() => confirmMapTargets(view, picks));
    await cancelAim();
    expect(onSpellCast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ engName: "Scorching Ray" }), expect.stringContaining("слот 2-го рівня"), { isTargetedOnMap: false });
  });

  it("поставлена зона теж", async () => {
    openSheet(buildCaster(ruleset));
    await aimWith("Fireball", /3-го рівня/);
    act(() => castOnArea(useAreaCastStore.getState().cast!, { creatureIds: [3], persIds: [] }));
    expect(onSpellCast).toHaveBeenCalledOnce();
  });

  it("закляття без прицілу — одразу", async () => {
    openSheet(buildCaster(ruleset));
    await castWith("Mage Armor", /1-го рівня/);
    expect(onSpellCast).toHaveBeenCalledOnce();
    expect(server.state.calls).toEqual(["spend-1"]);
  });
});

describe.each(EDITIONS)("прикликання й стрибок, %s", (ruleset) => {
  const summon = async () => {
    openSheet(buildCaster(ruleset));
    await castWith("Find Familiar", /1-го рівня/);
    expect(useSummonCastStore.getState().cast).not.toBeNull();
  };
  const leap = async () => {
    markOpenWorldScene(67);
    openSheet(buildCaster(ruleset));
    await castWith("Misty Step", /2-го рівня/);
    expect(useLeapCastStore.getState().cast).not.toBeNull();
  };

  it("закритий виклик повертає слот раз", async () => {
    await summon();
    act(() => { cancelSummonCast(); cancelSummonCast(); });
    await settle();
    expect(server.state.calls).toEqual(["spend-1", "restore-1"]);
    expect(onSpellCast).not.toHaveBeenCalled();
  });

  it("закликана істота — ні, навіть коли панель закрили до відповіді", async () => {
    await summon();
    const sent = holdSummonCast();
    act(() => cancelSummonCast());
    sent.keep();
    await settle();
    expect(server.state.calls).toEqual(["spend-1"]);
    expect(onSpellCast).toHaveBeenCalledOnce();
  });

  it("після відмови сервера виклик лишається, а закритий до неї повертає слот сам", async () => {
    await summon();
    act(() => holdSummonCast().release());
    expect(server.state.calls).toEqual(["spend-1"]);
    const sent = holdSummonCast();
    act(() => cancelSummonCast());
    sent.release();
    await settle();
    expect(server.state.calls).toEqual(["spend-1", "restore-1"]);
  });

  it("у 3D-світі виклик теж чекає на місце, а закритий повертає слот раз", async () => {
    markOpenWorldScene(67);
    await summon();
    expect(onSpellCast).not.toHaveBeenCalled();
    act(() => { cancelSummonCast(); cancelSummonCast(); });
    await settle();
    expect(server.state.calls).toEqual(["spend-1", "restore-1"]);
  });

  it("стрибок без місця повертає слот раз, а новий стрибок — слот попереднього", async () => {
    await leap();
    await castWith("Misty Step", /3-го рівня/);
    await settle();
    expect([...server.state.calls].sort()).toEqual(["restore-2", "spend-2", "spend-3"]);
    act(() => { cancelLeapCast(); cancelLeapCast(); });
    await settle();
    expect(server.state.slots.slice(0, 3)).toEqual([4, 3, 2]);
    expect(onSpellCast).not.toHaveBeenCalled();
  });

  it("перенесений герой слот витратив", async () => {
    await leap();
    act(() => { keepLeapCast(); cancelLeapCast(); });
    await settle();
    expect(server.state.calls).toEqual(["spend-2"]);
    expect(onSpellCast).toHaveBeenCalledOnce();
  });
});

describe("що саме повертає скасований приціл", () => {
  it("очки заклинань за домашнім правилом", async () => {
    openSheet({ ...buildCaster("RULES_2014"), houseRules: { magicSystem: "POINTS" }, spellPointsSpent: 0 } as unknown as PersWithRelations);
    await aimWith("Scorching Ray", /Очки чар: 2-й рівень/);
    await cancelAim();
    expect(server.state.calls).toEqual(["points 3", "points -3"]);
    expect(listReturnToasts()).toEqual(["Очки заклинань повернуто"]);
  });

  it("використання риси, що дає чаклування без слоту", async () => {
    openSheet(buildInitiate());
    await aimWith("Bless", /Без слоту/);
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-use", "restore-use"]);
    expect(listReturnToasts()).toEqual(["Використання повернуто"]);
  });
});

describe("мережа й відмова сервера", () => {
  it("без мережі повернення стає в чергу після витрати", async () => {
    server.state.isDown = true;
    openSheet(buildCaster("RULES_2014"));
    await aimWith("Scorching Ray", /2-го рівня/);
    await cancelAim();
    expect(readOfflineQueue()).toMatchObject([{ kind: "spend-spell-slot", slotLevel: 2 }, { kind: "restore-spell-slot", slotLevel: 2 }]);
    expect(readSlots(2)).toContain("3/3");
    expect(listReturnToasts()).toEqual(["Слот заклинань повернуто"]);
  });

  it("мережа зникла вже під час прицілу: повернення лишається в черзі", async () => {
    openSheet(buildCaster("RULES_2014"));
    await aimWith("Scorching Ray", /2-го рівня/);
    await settle();
    server.state.isDown = true;
    await cancelAim();
    expect(readOfflineQueue()).toMatchObject([{ kind: "restore-spell-slot", slotLevel: 2 }]);
  });

  it("відхилену витрату не повертає", async () => {
    server.state.refusal = "Немає слотів";
    openSheet(buildCaster("RULES_2014"));
    await aimWith("Scorching Ray", /2-го рівня/);
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-2"]);
    expect(listReturnToasts()).toEqual([]);
  });

  it("відмову в поверненні видно", async () => {
    openSheet(buildCaster("RULES_2014"));
    await aimWith("Scorching Ray", /2-го рівня/);
    await settle();
    server.state.refusal = "Збій";
    await cancelAim();
    expect(listReturnToasts()).toEqual([]);
    expect(mocks.toast.error).toHaveBeenCalledWith("Слот заклинань не повернуто. Поверніть на листі.");
  });
});

describe("«Благословення» на мапі", () => {
  const aimBlessing = async () => {
    openSheet(buildCaster("RULES_2014"));
    await aimWith("Bless", /1-го рівня/);
    await settle();
    pickMapTarget({ creatureId: 3 });
  };

  it("прийняте сервером слот не повертає, навіть коли приціл закрили до відповіді", async () => {
    await aimBlessing();
    let accept = (_: { ok: true; value: null }) => {};
    mocks.blessRoomTargetsAction.mockReturnValue(new Promise((resolve) => { accept = resolve; }));
    const blessing = confirmBlessing(view);
    await waitFor(() => expect(mocks.blessRoomTargetsAction).toHaveBeenCalled());
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-1"]);
    accept({ ok: true, value: null });
    await act(() => blessing);
    await settle();
    expect(server.state.calls).toEqual(["spend-1"]);
    expect(onSpellCast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ engName: "Bless" }), expect.any(String), { isTargetedOnMap: true });
  });

  it("після збою вибір лишається, а скасування повертає слот раз", async () => {
    await aimBlessing();
    mocks.blessRoomTargetsAction.mockResolvedValue({ ok: false, error: "Збій" });
    await act(() => confirmBlessing(view));
    expect(readTargeting()?.picks).toEqual([{ creatureId: 3 }]);
    expect(server.state.calls).toEqual(["spend-1"]);
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-1", "restore-1"]);
  });

  it("закрите до відповіді, яка виявилась збоєм, повертає слот саме", async () => {
    await aimBlessing();
    let refuse = (_: { ok: false; error: string }) => {};
    mocks.blessRoomTargetsAction.mockReturnValue(new Promise((resolve) => { refuse = resolve; }));
    const blessing = confirmBlessing(view);
    await waitFor(() => expect(mocks.blessRoomTargetsAction).toHaveBeenCalled());
    await cancelAim();
    refuse({ ok: false, error: "Збій" });
    await act(() => blessing);
    await settle();
    expect(server.state.calls).toEqual(["spend-1", "restore-1"]);
    expect(onSpellCast).not.toHaveBeenCalled();
  });
});

describe.each(EDITIONS)("перезавантаження з відкритим прицілом, %s", (ruleset) => {
  const leavePage = async () => {
    act(() => void window.dispatchEvent(new Event("pagehide")));
    await settle();
  };
  /// Нова сторінка: памʼять чиста, лишилося тільки сховище пристрою й те, що записав сервер.
  const reopenSheet = async () => {
    vi.resetModules();
    const queue = await import("@/lib/offline/queue");
    const { pers } = applyQueuedOperationsToSheet({ ...buildCaster(ruleset), maxSpellSlots: [4, 3, 2, 0, 0, 0, 0, 0, 0], currentSpellSlots: [...server.state.slots] } as unknown as PersWithRelations, null, queue.readOfflineQueue());
    return { slots: (pers.currentSpellSlots as number[]).slice(0, 3), queue };
  };
  const openRoomSheet = () => {
    renderHook(() => useAimReturnOnLeave());
    openSheet(buildCaster(ruleset));
  };
  afterEach(() => window.dispatchEvent(new Event("pageshow")));

  describe.each([["пласка мапа", null], ["3D-світ", 67]])("%s", (_, sceneId) => {
    it.each([["Scorching Ray", /2-го рівня/, 2], ["Fireball", /3-го рівня/, 3], ["Bless", /1-го рівня/, 1]] as const)("%s: слот повертається рівно раз, а закляття не відбулося", async (spell, slotName, slotLevel) => {
      markOpenWorldScene(sceneId);
      openRoomSheet();
      await aimWith(spell, slotName);
      await settle();
      await leavePage();
      await leavePage();
      expect(server.state.calls).toEqual([`spend-${slotLevel}`]);
      expect(onSpellCast).not.toHaveBeenCalled();
      const { slots, queue } = await reopenSheet();
      expect(slots).toEqual([4, 3, 2]);
      expect(queue.readOfflineQueue()).toMatchObject([{ kind: "restore-spell-slot", slotLevel, persId: 7 }]);
    });
  });

  it("відкритий виклик істоти теж повертає слот", async () => {
    openRoomSheet();
    await castWith("Find Familiar", /1-го рівня/);
    await settle();
    await leavePage();
    expect(server.state.calls).toEqual(["spend-1"]);
    expect((await reopenSheet()).slots).toEqual([4, 3, 2]);
  });

  it("кинуте, скасоване і відіслане до відповіді нічого не додає", async () => {
    openRoomSheet();
    await aimWith("Scorching Ray", /2-го рівня/);
    pickMapTarget({ creatureId: 3 });
    act(() => confirmMapTargets(view));
    await aimWith("Fireball", /3-го рівня/);
    act(() => { cancelAreaCast(); cancelAreaCast(); });
    await settle();
    await aimWith("Bless", /1-го рівня/);
    pickMapTarget({ creatureId: 3 });
    mocks.blessRoomTargetsAction.mockReturnValue(new Promise(() => {}));
    void confirmBlessing(view);
    await settle();
    await leavePage();
    expect(readOfflineQueue()).toEqual([]);
    expect(server.state.calls).toEqual(["spend-2", "spend-3", "restore-3", "spend-1"]);
  });

  it("сторінка повернулася з кешу браузера: приціл закрито, наступні чари знову йдуть одразу", async () => {
    openRoomSheet();
    await aimWith("Scorching Ray", /2-го рівня/);
    await settle();
    await leavePage();
    window.dispatchEvent(new Event("pageshow"));
    clearOfflineQueue();
    expect(readTargeting()).toBeNull();
    expect(readSlots(2)).toContain("3/3");
    await aimWith("Scorching Ray", /2-го рівня/);
    await cancelAim();
    expect(server.state.calls).toEqual(["spend-2", "spend-2", "restore-2"]);
  });
});
