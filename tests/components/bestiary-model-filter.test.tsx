// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { BestiaryClient } from "@/components/bestiary/BestiaryClient";
import type { CreatureIndexEntry } from "@/lib/bestiary-index";
import { getCreatureIndex } from "@/lib/bestiaryData";
import { dispatchLocationChange } from "@/lib/spell-link";

const fetchModelledCreatureKeys = vi.hoisted(() => vi.fn<() => Promise<string[] | null>>());
vi.mock("@/lib/auth", () => ({ auth: async () => null }));
vi.mock("@/lib/catalog-reads", () => ({
  fetchModelledCreatureKeys,
  fetchCreatureKeysMatchingText: async () => [],
  fetchCreatureStatblock: async () => ({ creature: null, loreGroup: null }),
  fetchHomebrewEntries: async () => [],
}));
vi.mock("@/server/db/wildshape-actions", () => ({ attachWildshapeForm: vi.fn(), loadWildshapeCharacters: async () => [], loadWildshapePicker: vi.fn() }));
vi.mock("@/components/bestiary/BestiaryStatblockPanel", () => ({ StatblockPanel: () => null }));
type ListProps = { data: CreatureIndexEntry[]; activeFiltersCount: number; onOpenFilters: () => void; onClearFilters: () => void; filterDialogContent: ReactNode };
vi.mock("@/components/catalogs/ContentListPage", () => ({
  ContentListPage: ({ data, activeFiltersCount, onOpenFilters, onClearFilters, filterDialogContent }: ListProps) => (
    <div>
      <output aria-label="список">{data.map((entry) => entry.key).sort().join(" ")}</output>
      <output aria-label="фільтрів">{activeFiltersCount}</output>
      <button onClick={onOpenFilters}>Відкрити</button>
      <button onClick={onClearFilters}>Очистити</button>
      {filterDialogContent}
    </div>
  ),
}));

const index = getCreatureIndex("RULES_2014").filter((entry) => ["wolf", "guard", "aboleth"].includes(entry.key));
const showBestiary = (query = "") => {
  window.history.replaceState(null, "", `/bestiary${query}`);
  render(<BestiaryClient index={index} initialStatblock={null} />);
};
const readList = () => screen.getByLabelText("список").textContent;
const findChip = () => screen.queryByRole("button", { name: "Має 3D-модель", hidden: true });

/// На сайті про зміну адреси сповіщає SpellInfoModal; тут його нема.
beforeAll(() => {
  const replaceState = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args) => {
    replaceState(...args);
    dispatchLocationChange();
  };
});
beforeEach(() => fetchModelledCreatureKeys.mockReset().mockResolvedValue(["wolf", "guard"]));
afterEach(cleanup);

it("вмикається чипом, лишає істот із моделлю і скидається разом з іншими фільтрами", async () => {
  showBestiary("?room=5");
  fireEvent.click(screen.getByText("Відкрити"));
  await waitFor(() => expect(findChip()).not.toBeNull());
  expect(readList()).toBe("aboleth guard wolf");

  fireEvent.click(findChip()!);
  await waitFor(() => expect(readList()).toBe("guard wolf"));
  expect(findChip()!.getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByLabelText("фільтрів").textContent).toBe("1");
  expect(window.location.search).toBe("?room=5&model3d=1");

  fireEvent.click(screen.getByText("Очистити"));
  await waitFor(() => expect(readList()).toBe("aboleth guard wolf"));
  expect(window.location.search).toBe("?room=5");
});

it("без доступу до 3D чипа немає, а чуже посилання з фільтром списку не звужує", async () => {
  fetchModelledCreatureKeys.mockResolvedValue(null);
  showBestiary("?model3d=1");
  fireEvent.click(screen.getByText("Відкрити"));
  await waitFor(() => expect(fetchModelledCreatureKeys).toHaveBeenCalled());
  await screen.findByText("Фільтри бестіарію");

  expect(findChip()).toBeNull();
  expect(readList()).toBe("aboleth guard wolf");
  expect(screen.getByLabelText("фільтрів").textContent).toBe("0");
});
