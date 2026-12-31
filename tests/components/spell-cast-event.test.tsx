// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { GameRollPublication } from "@/lib/components/game/build-game-roll";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

const publishGameRoll = vi.hoisted(() => vi.fn());
const spendSpellSlot = vi.hoisted(() => vi.fn(async () => ({ success: true, currentSpellSlots: [3, 0, 0, 0, 0, 0, 0, 0, 0] })));

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/actions/spell-actions", () => ({ removeSpellFromPers: vi.fn(), setSpellPrepared: vi.fn(), updateSpellBadgeForPers: vi.fn() }));
vi.mock("@/lib/actions/spell-slots", () => ({ spendPactSlot: vi.fn(), spendSpellSlot, restorePactSlot: vi.fn(), restoreSpellSlot: vi.fn() }));
vi.mock("@/lib/actions/feature-uses", () => ({ spendFeatureUse: vi.fn(), restoreFeatureUse: vi.fn(), setFeatureActive: vi.fn() }));
vi.mock("@/hooks/useOfflineQueue", () => ({
  useOfflineQueue: () => ({ isOnline: true, commitOperation: async (operation: { operationId: string }, send: (operationId: string) => Promise<unknown>) => ({ queued: false, result: await send(operation.operationId) }) }),
}));
vi.mock("@/lib/components/characterSheet/AddSpellDialog", () => ({ default: () => null }));
vi.mock("@/lib/components/game/game-roll-publisher", async (load) => ({ ...(await load<object>()), publishGameRoll }));

import { findCuePresentation } from "@/components/games/world3d/effects/open-effects";
import MagicSlide from "@/lib/components/characterSheet/slides/MagicSlide";
import { markOpenMapScene, markOpenWorldScene, publishSpellCast } from "@/lib/components/game/open-room-roll";
import { toEntitySlug } from "@/lib/slug-utils";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import { findBeat } from "@/rules/world3d/combat/beats";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { parseGameRollDraft } from "@/server/game-sessions/parse-game-roll-draft";
import spells from "@/lib/generated/spells.json";
import spells2024 from "../../data/2024/normalized/spells.json";

const SCENE = 67;
const spellRow = (spellId: number, name: string, engName: string, level: number) => ({
  persSpellId: spellId, spellId, isPrepared: true, badgeText: "Чарівник", excludeFromPreparedCount: false, excludeFromKnownCount: false,
  spell: { spellId, name: `${name} [${engName}]`, engName, level, ruleset: "RULES_2014", castingTime: "1 дія", range: "На себе" },
});
const wizard = {
  persId: 7, name: "Каель", ruleset: "RULES_2014", level: 3, str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10,
  currentSpellSlots: [4, 0, 0, 0, 0, 0, 0, 0, 0], currentPactSlots: 0,
  class: { name: "WIZARD_2014", primaryCastingStat: "INT", spellcastingType: "FULL" }, subclass: null, race: { name: "HUMAN_2014" }, feats: [], multiclasses: [],
  persSpells: [spellRow(1, "Щит", "Shield", 1), spellRow(2, "Світло", "Light", 0), spellRow(3, "Вогняний снаряд", "Fire Bolt", 0)],
} as unknown as PersWithRelations;

const readPublication = () => publishGameRoll.mock.calls[0]?.[1] as GameRollPublication;
const renderSheet = () => render(<MagicSlide pers={wizard} spellcastingSources={[]} onPersUpdate={vi.fn()} />);

async function castShield() {
  renderSheet();
  const trigger = screen.getByRole("button", { name: /^Накласти «Щит/ });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "touch" });
  fireEvent.click(trigger, { detail: 1 });
  fireEvent.click(await screen.findByRole("menuitem", { name: /Слот 1-го рівня/ }));
  await waitFor(() => expect(spendSpellSlot).toHaveBeenCalledOnce());
}

beforeEach(() => {
  useGameSessionStore.setState({ active: { id: 119, name: "Урвище" } } as never);
  useSheetPersStore.setState({ pers: wizard } as never);
  markOpenWorldScene(SCENE);
});
afterEach(() => {
  markOpenWorldScene(null);
  cleanup();
  vi.clearAllMocks();
});

describe("чаклування без кидка", () => {
  it("«Щит» з листа списує слот і показує себе столу один раз", async () => {
    await castShield();
    await waitFor(() => expect(publishGameRoll).toHaveBeenCalledOnce());
    expect(readPublication()).toMatchObject({ label: "Щит · слот 1-го рівня", isFromSheet: true, roll: { groups: [], worldCue: { sceneId: SCENE, spell: "Shield", ruleset: "RULES_2014" } } });
  });

  it("на пласкій мапі «Щит» теж бачить увесь стіл, а кидок зброї сцени не несе", async () => {
    markOpenWorldScene(null);
    const leaveMap = markOpenMapScene(68);
    await castShield();
    await waitFor(() => expect(publishGameRoll).toHaveBeenCalledOnce());
    leaveMap();
    expect(readPublication().roll.worldCue).toEqual({ sceneId: 68, from: null, spell: "Shield", volume: null, ruleset: "RULES_2014" });
  });

  it("без відкритого світу й мапи запису немає", async () => {
    markOpenWorldScene(null);
    await castShield();
    expect(publishGameRoll).not.toHaveBeenCalled();
  });

  it("запис зони після перезавантаження йде від її героя і без відкритого листа", () => {
    useSheetPersStore.setState({ pers: null } as never);
    const shield = { engName: "Shield", name: "Щит", ruleset: "RULES_2014", slotLabel: null } as const;
    publishSpellCast(shield);
    expect(publishGameRoll).not.toHaveBeenCalled();
    publishSpellCast({ ...shield, persId: 12 });
    expect(publishGameRoll.mock.calls).toMatchObject([[{ sessionId: 119, persId: 12, creatureId: null, heroPersId: null }, { isFromSheet: true, roll: { worldCue: { sceneId: SCENE } } }]]);
  });

  it("замовляння без кубиків має кнопку лише у світі, а з кубиками лишає кидок", async () => {
    renderSheet();
    const trigger = screen.getByRole("button", { name: /^Накласти «Світло/ });
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "touch" });
    fireEvent.click(trigger, { detail: 1 });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Накласти" }));
    expect(readPublication()).toMatchObject({ label: "Світло", roll: { worldCue: { spell: "Light", choice: "amber" } } });
    expect(screen.queryByRole("button", { name: /^Накласти «Вогняний снаряд/ })).toBeNull();
    act(() => markOpenWorldScene(null));
    expect(screen.queryByRole("button", { name: /^Накласти «Світло/ })).toBeNull();
  });
});

describe("усі заклинання з власним виглядом", () => {
  const namesBySlug = new Map([...(spells as { engName: string }[]), ...spells2024].map(({ engName }) => [toEntitySlug(engName), engName]));

  it.each(PRESENTED_SPELLS.flatMap((slug) => (["RULES_2014", "RULES_2024"] as const).map((ruleset) => [slug, ruleset] as const)))("%s (%s) доходить від листа до свого показу", (slug, ruleset) => {
    const engName = namesBySlug.get(slug);
    expect(engName).toBeDefined();
    publishSpellCast({ engName: engName!, name: engName!, ruleset, slotLabel: null });
    const { label, roll } = readPublication();
    const parsed = parseGameRollDraft({ idempotencyKey: "0b7c3c1e-1d2f-4a9b-8c3d-5e6f7a8b9c0d", visibility: "PUBLIC", source: "CHARACTER", persId: 7, label, rolledAt: new Date().toISOString(), roll });
    if (!("draft" in parsed)) throw new Error(parsed.problem);
    const beat = findBeat({ seq: 1, authorUserId: 7, label, source: "CHARACTER", roll: parsed.draft.roll, target: null, saves: null, heroTarget: null });
    expect(beat).toMatchObject({ kind: "cast", cue: { ruleset } });
    const shown = findCuePresentation({ ruleset, spell: toEntitySlug(beat!.cue!.spell!), damageType: beat!.damageType, volume: null, from: new Vector3(), to: new Vector3(), targets: [], seed: 1 });
    expect(shown.palette).toEqual(findSpellPresentation(ruleset, slug)!.palette);
    expect(shown.recipe).toBe(findSpellPresentation(ruleset, slug)!.recipe);
  });
});
