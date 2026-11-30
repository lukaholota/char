// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PersWithRelations } from "@/lib/actions/pers";
import { InventoryCard, InventoryFields } from "@/lib/components/characterSheet/InventoryCard";

const { updateCharacterAction, toast } = vi.hoisted(() => ({
  updateCharacterAction: vi.fn(async (): Promise<{ success: true } | { success: false; error: string }> => ({ success: true })),
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));

vi.mock("@/lib/actions/update-character", () => ({ updateCharacterAction }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/hooks/useOfflineQueue", () => ({
  useOfflineQueue: () => ({ isOnline: true, commitOperation: async (_operation: unknown, send: () => Promise<unknown>) => ({ queued: false, result: await send() }) }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function buildPers(inventory: Partial<PersWithRelations> = {}): PersWithRelations {
  return { persId: 9, customEquipment: "Рюкзак\nСтріли x20", cp: "0", sp: "3", ep: "0", gp: "15", pp: "0", ...inventory } as unknown as PersWithRelations;
}

const equipment = () => screen.getByLabelText("Спорядження") as HTMLTextAreaElement;
const gold = () => screen.getByLabelText("Золоті монети") as HTMLInputElement;
const waitForAutosave = () => act(async () => vi.advanceTimersByTimeAsync(2000));

describe("інвентар на слайді «Спорядження»", () => {
  it("показує монети й список, а правка зберігається одним пакетом після паузи", async () => {
    render(<InventoryCard pers={buildPers()} />);
    expect(gold().value).toBe("15");
    expect(equipment().value).toBe("Рюкзак\nСтріли x20");

    fireEvent.change(gold(), { target: { value: "12" } });
    expect(updateCharacterAction).not.toHaveBeenCalled();
    await waitForAutosave();

    expect(updateCharacterAction).toHaveBeenCalledWith({ persId: 9, data: { customEquipment: "Рюкзак\nСтріли x20", cp: "0", sp: "3", ep: "0", gp: "12", pp: "0" } });
  });

  it("старі дані з сервера не перетирають щойно збережене, а нові — підхоплюються", async () => {
    const { rerender } = render(<InventoryCard pers={buildPers()} />);
    fireEvent.change(gold(), { target: { value: "12" } });
    await waitForAutosave();

    rerender(<InventoryCard pers={buildPers({ sp: "4" })} />);
    expect(gold().value).toBe("12");

    rerender(<InventoryCard pers={buildPers({ gp: "12" })} />);
    rerender(<InventoryCard pers={buildPers({ gp: "30" })} />);
    expect(gold().value).toBe("30");
  });

  it("те, що гравець дописав під час збереження, лишається", async () => {
    const { rerender } = render(<InventoryCard pers={buildPers()} />);
    fireEvent.change(gold(), { target: { value: "12" } });
    await waitForAutosave();
    fireEvent.change(equipment(), { target: { value: "Рюкзак" } });

    rerender(<InventoryCard pers={buildPers({ gp: "12" })} />);

    expect(equipment().value).toBe("Рюкзак");
  });

  it("інвентар на «Головній» і на «Спорядженні» показує те саме після збереження", async () => {
    const renderBoth = (pers: PersWithRelations) => (
      <>
        <InventoryFields pers={pers} />
        <InventoryCard pers={pers} />
      </>
    );
    const { rerender } = render(renderBoth(buildPers()));
    const [mainGold, equipmentGold] = screen.getAllByLabelText("Золоті монети") as HTMLInputElement[];
    fireEvent.change(mainGold, { target: { value: "12" } });
    await waitForAutosave();
    expect(updateCharacterAction).toHaveBeenCalledTimes(1);

    rerender(renderBoth(buildPers({ gp: "12" })));

    expect(equipmentGold.value).toBe("12");
    expect(mainGold.value).toBe("12");
  });

  it("помилка збереження показується, а лист лише для читання нічого не шле", async () => {
    updateCharacterAction.mockResolvedValueOnce({ success: false, error: "Немає доступу до персонажа" });
    render(<InventoryCard pers={buildPers()} />);
    fireEvent.change(gold(), { target: { value: "1" } });
    await waitForAutosave();
    expect(toast.error).toHaveBeenCalledWith("Немає доступу до персонажа");

    cleanup();
    vi.clearAllMocks();
    render(<InventoryCard pers={buildPers()} isReadOnly />);
    expect(gold().disabled).toBe(true);
    await waitForAutosave();
    expect(updateCharacterAction).not.toHaveBeenCalled();
  });
});
