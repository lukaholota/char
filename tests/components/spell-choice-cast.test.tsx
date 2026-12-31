// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";

const openSpellCast = vi.hoisted(() => vi.fn());
const openRoomRoll = vi.hoisted(() => vi.fn());
const spendSpellSlot = vi.hoisted(() => vi.fn(async () => ({ success: true, currentSpellSlots: [3, 2, 0, 0, 0, 0, 0, 0, 0] })));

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
vi.mock("@/lib/components/game/open-spell-cast", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/components/game/open-spell-cast")>()), openSpellCast }));
vi.mock("@/lib/components/game/open-room-roll", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/components/game/open-room-roll")>()), openRoomRoll }));

import MagicSlide from "@/lib/components/characterSheet/slides/MagicSlide";
import { SheetStatesProvider } from "@/lib/components/characterSheet/states/SheetStatesContext";
import type { SheetStatesControl } from "@/lib/components/characterSheet/states/useSheetStates";
import { markOpenWorldScene } from "@/lib/components/game/open-room-roll";

const spellRow = (spellId: number, engName: string, level: number, ruleset = "RULES_2014") => ({
  persSpellId: spellId, spellId, isPrepared: true, badgeText: "Чарівник", excludeFromPreparedCount: false, excludeFromKnownCount: false,
  spell: { spellId, name: `${engName} [${engName}]`, engName, level, ruleset, castingTime: "1 дія", range: "90 футів", hasConcentration: "ні" },
});
const wizard = {
  persId: 7, name: "Каель", ruleset: "RULES_2014", level: 9, str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10,
  currentSpellSlots: [4, 2, 0, 0, 0, 0, 0, 0, 0], currentPactSlots: 0,
  class: { name: "WIZARD_2014", primaryCastingStat: "INT", spellcastingType: "FULL" }, subclass: null, race: { name: "HUMAN_2014" }, feats: [], multiclasses: [],
  persSpells: [spellRow(1, "Chromatic Orb", 1), spellRow(2, "Fireball", 3), spellRow(3, "Druidcraft", 0), spellRow(4, "Enlarge/Reduce", 2), spellRow(5, "Chaos Bolt", 1), spellRow(6, "Sorcerous Burst", 0, "RULES_2024")],
} as unknown as PersWithRelations;

const onSpellCast = vi.fn();
const renderSheet = () =>
  render(
    <SheetStatesProvider control={{ onSpellCast, pers: wizard, isReadOnly: false } as unknown as SheetStatesControl}>
      <MagicSlide pers={wizard} spellcastingSources={[]} onPersUpdate={vi.fn()} />
    </SheetStatesProvider>,
  );
function openMenu(spell: string) {
  const trigger = screen.getByRole("button", { name: new RegExp(`^Накласти «${spell}`) });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "touch" });
  fireEvent.click(trigger, { detail: 1 });
}
const listMenu = async () => (await screen.findAllByRole("menuitem")).map(({ textContent }) => textContent);
const cast = async (option: RegExp) => fireEvent.click(await screen.findByRole("menuitem", { name: option }));

afterEach(() => {
  markOpenWorldScene(null);
  cleanup();
  vi.clearAllMocks();
});

describe("гравець нічого не обрав", () => {
  it("аркуш, комірка й кидок «Хроматичної кулі» ті самі, що й до появи вибору", async () => {
    renderSheet();
    openMenu("Chromatic Orb");
    expect(await listMenu()).toEqual(["Слот 1-го рівня4", "Слот 2-го рівня2", "Слот 3-го рівня0", "Слот 4-го рівня0", "Слот 5-го рівня0"]);
    await cast(/Слот 1-го рівня/);
    expect(spendSpellSlot).toHaveBeenCalledExactlyOnceWith(7, 1, expect.any(String));
    expect(onSpellCast).not.toHaveBeenCalled();
    openSpellCast.mock.calls[0][0].spending.keep();
    expect(onSpellCast).toHaveBeenCalledExactlyOnceWith(wizard.persSpells[0].spell, "слот 1-го рівня", { isTargetedOnMap: false });
    const spell = { engName: "Chromatic Orb", level: 1, ruleset: "RULES_2014" };
    expect(openSpellCast.mock.calls).toEqual([[
      { engName: "Chromatic Orb", name: "Chromatic Orb [Chromatic Orb]", ruleset: "RULES_2014", rangeText: "90 футів", slotLevel: 1, slotLabel: "Слот 1-го рівня", isSlotSpent: true, spending: { giveBack: expect.any(Function), keep: expect.any(Function) } },
      expect.objectContaining({ title: "Chromatic Orb [Chromatic Orb]", spell, actions: [expect.objectContaining({ label: "Атака" }), { key: expect.any(String), label: "Шкода", count: 3, sides: 8, bonus: 0, isD20: false }] }),
    ]]);
  });
});

const choose = async (name: RegExp) => fireEvent.click(await screen.findByRole("menuitemradio", { name }));
const listChoices = () => screen.queryAllByRole("menuitemradio").map(({ textContent }) => textContent);

describe("гравець обирає варіант у меню чаклування", () => {
  it("вид шкоди видно без 3D-світу, він доходить до кидка й аркуша, а меню лишається відкритим", async () => {
    renderSheet();
    openMenu("Chromatic Orb");
    await choose(/Холодом/);
    expect(screen.getByRole("menuitemradio", { name: /Холодом/ }).getAttribute("aria-checked")).toBe("true");
    await cast(/Слот 2-го рівня/);
    expect(onSpellCast).not.toHaveBeenCalled();
    openSpellCast.mock.calls[0][0].spending.keep();
    expect(onSpellCast).toHaveBeenCalledExactlyOnceWith(wizard.persSpells[0].spell, "слот 2-го рівня · холодом", { isTargetedOnMap: false, choice: "COLD" });
    const [input, roll] = openSpellCast.mock.calls[0];
    expect(input).toMatchObject({ choice: "COLD", slotLevel: 2 });
    expect(roll.spell).toMatchObject({ choice: "COLD" });
    expect(roll.actions[1]).toMatchObject({ label: "Шкода", damageType: "COLD" });
  });

  it("другий дотик знімає вибір", async () => {
    renderSheet();
    openMenu("Chromatic Orb");
    await choose(/Холодом/);
    await choose(/Холодом/);
    await cast(/Слот 1-го рівня/);
    expect(openSpellCast.mock.calls[0][0]).not.toHaveProperty("choice");
  });

  it("дію закляття питає лише 3D-світ, а «Стрілу хаосу» й «Вогняну кулю» — ніхто", async () => {
    renderSheet();
    openMenu("Enlarge/Reduce");
    await listMenu();
    expect(listChoices()).toEqual([]);
    cleanup();
    markOpenWorldScene(9);
    for (const [spell, choices] of [["Enlarge/Reduce", ["Збільшення", "Зменшення"]], ["Chaos Bolt", []], ["Fireball", []]] as const) {
      renderSheet();
      openMenu(spell);
      await listMenu();
      expect(listChoices(), spell).toEqual(choices);
      cleanup();
    }
  });

  it("замовляння з вибором виду шкоди має меню і без 3D-світу, без вибору — лише у світі", async () => {
    renderSheet();
    expect(screen.queryByRole("button", { name: /^Накласти «Druidcraft/ })).toBeNull();
    openMenu("Sorcerous Burst");
    await choose(/Вогняна/);
    await cast(/^Накласти$/);
    expect(openRoomRoll).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ spell: { engName: "Sorcerous Burst", level: 0, ruleset: "RULES_2024", choice: "FIRE" } }));
    expect(spendSpellSlot).not.toHaveBeenCalled();
  });
});
