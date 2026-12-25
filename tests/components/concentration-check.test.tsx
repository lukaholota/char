// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";
import { useSheetStates } from "@/lib/components/characterSheet/states/useSheetStates";

const { toast, setConcentration } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(() => "offer"), { dismiss: vi.fn() }), setConcentration: vi.fn(async () => ({ success: true })) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/actions/feature-uses", () => ({}));
vi.mock("@/lib/actions/pers-effects", () => ({ setConcentration }));
vi.mock("@/lib/monitoring/posthog-client", () => ({ capturePostHogEvent: vi.fn() }));
vi.mock("@/hooks/useOfflineQueue", () => ({ useOfflineQueue: () => ({ commitOperation: async (_: unknown, send: () => Promise<unknown>) => ({ queued: false, result: await send() }) }) }));

const HOLD = { spellId: 77, name: "Стримування особи [Hold Person]", engName: "Hold Person", hasConcentration: "так" };
const pers = {
  persId: 1, ruleset: "RULES_2014", level: 5, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, exhaustionLevel: 0,
  effects: [{ persEffectId: 1, effectKey: "CONCENTRATION", spellId: HOLD.spellId, endsWithConcentration: false, spell: HOLD }],
  features: [], class: { name: "WIZARD_2014", features: [] }, subclass: null, multiclasses: [], race: { traits: [] }, subrace: null, raceVariants: [], raceChoiceOptions: [],
  choiceOptions: [], classOptionalFeatures: [], feats: [], magicItems: [], armors: [], statBonuses: {}, statModifierBonuses: {},
} as unknown as PersWithRelations;

const openStates = () =>
  renderHook((sheet: PersWithRelations) => useSheetStates({ pers: sheet, onPersUpdate: vi.fn(), groupedFeatures: null, catalog: [], isReadOnly: false }), { initialProps: pers });

beforeEach(() => vi.clearAllMocks());

describe("концентрація під шкодою", () => {
  it("лист пропонує ряткидок, а концентрацію до кидка не чіпає", async () => {
    const { result } = openStates();
    await act(async () => result.current.promptConcentrationCheck(8));
    expect(toast.mock.calls[0][0]).toBe("Ряткидок концентрації · СК 10");
    expect(setConcentration).not.toHaveBeenCalled();
    expect(toast.dismiss).not.toHaveBeenCalled();
  });

  it("сервер зняв концентрацію сам — пропозиція кинути за неї зникає, а нової вже нема", async () => {
    const { result, rerender } = openStates();
    await act(async () => result.current.promptConcentrationCheck(8));
    rerender({ ...pers, effects: [] });
    expect(toast.dismiss).toHaveBeenCalledExactlyOnceWith("offer");
    await act(async () => result.current.promptConcentrationCheck(8));
    expect(toast).toHaveBeenCalledOnce();
    expect(setConcentration).not.toHaveBeenCalled();
  });

  it("те саме закляття, накладене вдруге, — нове чаклування, а не повтор старої концентрації", async () => {
    const { result } = openStates();
    await act(async () => result.current.onSpellCast(HOLD));
    expect(setConcentration).toHaveBeenCalledExactlyOnceWith({ persId: 1, spellId: 77, isNewCast: true });
  });
});
