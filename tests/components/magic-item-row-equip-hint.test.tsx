// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MagicItemRow, type PersMagicItemLink } from "@/lib/components/characterSheet/MagicItemRow";
import { MagicItemsCard } from "@/lib/components/characterSheet/MagicItemsCard";
import { InventoryFields } from "@/lib/components/characterSheet/InventoryCard";
import { MagicItemInfoModal } from "@/lib/components/levelUp/MagicItemInfoModal";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { ReactNode } from "react";

const { updateMagicItem, deleteMagicItem, refresh } = vi.hoisted(() => ({
  updateMagicItem: vi.fn(),
  deleteMagicItem: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/lib/actions/magic-item-actions", () => ({
  setMagicItemChargesMax: vi.fn(), stepMagicItemCharges: vi.fn(), drinkPotion: vi.fn(),
  updateMagicItem, deleteMagicItem,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/components/characterSheet/AddMagicItemDialog", () => ({ default: () => null }));
vi.mock("@/lib/components/characterSheet/PersHouseRulesDialog", () => ({ PersHouseRulesDialog: ({ trigger }: { trigger: ReactNode }) => trigger }));
vi.mock("@/lib/components/characterSheet/usePersInventoryDraft", () => ({
  usePersInventoryDraft: () => ({ draft: { customEquipment: "", cp: "0", sp: "0", ep: "0", gp: "0", pp: "0" }, changeField: vi.fn() }),
}));

afterEach(cleanup);
beforeEach(() => {
  updateMagicItem.mockReset().mockResolvedValue({ success: true });
  deleteMagicItem.mockReset().mockResolvedValue({ success: true });
  refresh.mockClear();
});

const DAGON = "**Промінь (витрачає 1 заряд).** Дистанційна атака заклинанням: +7 до влучання. Влучання: 5к10 силової шкоди.\n\nПредмет має 3 заряди.";

function buildLink(item: { name: string; itemType: string; description: string }, isEquipped: boolean): PersMagicItemLink {
  return {
    persMagicItemId: 1, persId: 1, magicItemId: 1, isEquipped, isAttuned: false, chargesMax: null, chargesCurrent: null, persWeaponId: null, quantity: 1,
    magicItem: { magicItemId: 1, engName: item.name, rarity: "RARE", requiresAttunement: false, imageKey: null, ...item },
  } as unknown as PersMagicItemLink;
}

function renderRow(link: PersMagicItemLink) {
  render(<MagicItemRow pmi={link} isRemoving={false} onSelect={vi.fn()} />);
}

describe("гравець бачить, що предмет треба екіпірувати", () => {
  it("предмет з кидками в описі підказує екіпірувати, поки не екіпірований", () => {
    renderRow(buildLink({ name: "Dagon", itemType: "WONDROUS_ITEM", description: DAGON }, false));
    expect(screen.getByText("Щоб користуватися, екіпіруйте предмет.")).toBeTruthy();
  });

  it("екіпірований предмет і зілля без перемикача підказки не мають", () => {
    renderRow(buildLink({ name: "Dagon", itemType: "WONDROUS_ITEM", description: DAGON }, true));
    renderRow(buildLink({ name: "Зілля лікування", itemType: "POTION", description: "Ви відновлюєте 2к4 + 2 хітів." }, false));
    expect(screen.queryByText(/Щоб користуватися/)).toBeNull();
  });
});

describe("керування предметом у деталях листа", () => {
  const cloak = buildLink({ name: "Мантія очей", itemType: "WONDROUS_ITEM", description: "Мантія допомагає бачити." }, true);
  const item = { ...cloak.magicItem, requiresAttunement: true };
  const link = { ...cloak, magicItem: item, isAttuned: true };
  const buildPers = (pmi: PersMagicItemLink) => ({
    persId: 1, level: 1, class: { name: "FIGHTER" }, multiclasses: [], magicItems: [pmi], weapons: [],
    currentHp: 5, maxHp: 10, ruleset: "RULES_2014", name: "Герой",
  }) as unknown as PersWithRelations;

  it("повторне відкриття й закриття через затемнення прибирає запис модалки з історії", async () => {
    window.history.replaceState({}, "", "/char/1");
    render(<MagicItemsCard pers={buildPers(link)} />);
    for (let attempt = 0; attempt < 2; attempt++) {
      fireEvent.click(screen.getByRole("button", { name: /^Мантія очей/ }));
      await waitFor(() => expect(window.history.state?.__modalBackButtonToken).toBeTruthy());
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      const overlay = document.querySelector("[data-rpg-dialog-overlay]")!;
      fireEvent.pointerDown(overlay, { pointerType: "touch" });
      fireEvent.click(overlay);
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(window.history.state?.__modalBackButtonToken).toBeUndefined());
    }
  });

  it("назва предмета в інвентарі відкриває керування тим самим примірником", async () => {
    render(<InventoryFields pers={buildPers(link)} />);
    fireEvent.click(screen.getByRole("button", { name: "Мантія очей" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("switch", { name: /^Екіпіровано:/ }));
    await waitFor(() => expect(updateMagicItem).toHaveBeenCalledWith(1, { isEquipped: false }));
    fireEvent.click(dialog.getByRole("button", { name: "Закрити" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("рядок лише відкриває деталі, з яких можна змінити стан або видалити предмет", async () => {
    render(<MagicItemsCard pers={buildPers(link)} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Видалити:/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Мантія очей/ }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: /^Скасувати налаштування:/ }));
    await waitFor(() => expect(updateMagicItem).toHaveBeenCalledWith(1, { isAttuned: false }));
    await waitFor(() => expect(dialog.getByRole("switch").hasAttribute("disabled")).toBe(false));
    fireEvent.click(dialog.getByRole("switch", { name: /^Екіпіровано:/ }));
    await waitFor(() => expect(updateMagicItem).toHaveBeenCalledWith(1, { isEquipped: false }));
    await waitFor(() => expect(dialog.getByRole("button", { name: /^Видалити:/ }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(dialog.getByRole("button", { name: /^Видалити:/ }));
    expect(deleteMagicItem).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: /^Підтвердити видалення:/ }));
    await waitFor(() => expect(deleteMagicItem).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(refresh).toHaveBeenCalled();
  });

  it("заряди видно в рядку, змінити їх можна лише в деталях", () => {
    const charged = buildLink({ name: "Dagon", itemType: "WONDROUS_ITEM", description: DAGON }, true);
    render(<MagicItemsCard pers={buildPers(charged)} />);
    expect(screen.getByText("Заряди 3/3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Витратити заряд:/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Dagon/ }));
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: /^Витратити заряд:/ })).toBeTruthy();
  });

  it("невдале видалення лишає предмет відкритим для повторної спроби", async () => {
    deleteMagicItem.mockResolvedValueOnce({ success: false, error: "Помилка при видаленні предмета" });
    render(<MagicItemsCard pers={buildPers(link)} />);
    fireEvent.click(screen.getByRole("button", { name: /^Мантія очей/ }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: /^Видалити:/ }));
    fireEvent.click(dialog.getByRole("button", { name: /^Підтвердити видалення:/ }));
    await waitFor(() => expect(deleteMagicItem).toHaveBeenCalledWith(1));
    await waitFor(() => expect(dialog.getByRole("button", { name: /^Видалити:/ }).hasAttribute("disabled")).toBe(false));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("кількість витратних предметів змінюється в деталях", async () => {
    const potion = buildLink({ name: "Зілля лікування [Potion of Healing]", itemType: "POTION", description: "Зілля відновлює хіти." }, false);
    const stack = { ...potion, magicItem: { ...potion.magicItem, engName: "Potion of Healing" }, quantity: 3 };
    render(<MagicItemsCard pers={buildPers(stack)} />);
    expect(screen.getByText("×3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Більше" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Зілля лікування/ }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Зілля лікування [Potion of Healing]", { selector: "h2.font-sans" }).classList.contains("uppercase")).toBe(true);
    expect(dialog.getAllByText("Potion of Healing")).toHaveLength(1);
    const drink = dialog.getByRole("button", { name: "Випити" });
    const quantity = dialog.getByRole("group", { name: /^Кількість:/ });
    expect(drink.compareDocumentPosition(quantity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Більше" }));
    await waitFor(() => expect(updateMagicItem).toHaveBeenCalledWith(1, { quantity: 4 }));
    expect(dialog.queryByRole("switch")).toBeNull();
  });

  it("перегляд чужого листа і звичайної картки предмета без керування", () => {
    const { unmount } = render(<MagicItemsCard pers={buildPers(link)} isReadOnly />);
    fireEvent.click(screen.getByRole("button", { name: /^Мантія очей/ }));
    expect(within(screen.getByRole("dialog")).queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Видалити:/ })).toBeNull();
    unmount();
    render(<MagicItemInfoModal item={item} open onOpenChange={vi.fn()} />);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Скасувати налаштування:/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Видалити:/ })).toBeNull();
  });
});
