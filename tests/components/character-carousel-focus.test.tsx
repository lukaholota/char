// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";

const wildshape = vi.hoisted(() => ({ active: null, standing: null, forms: [], uses: null, isLoaded: true, isPending: false, reload: () => {}, applyUsesRemaining: () => {} }));
vi.mock("@/lib/components/characterSheet/useWildshapeState", () => ({ useWildshapeState: () => wildshape }));
vi.mock("@/lib/components/characterSheet/useSheetFeatureUses", () => ({ useSheetFeatureUses: () => ({}) }));
vi.mock("@/lib/components/characterSheet/PinnedSheetResources", () => ({ PinnedSheetResources: () => null }));
vi.mock("@/lib/components/game/room-blessing", () => ({ useRoomBlessedPers: (pers: unknown) => pers }));
vi.mock("@/lib/components/game/useRoomHeroState", () => ({ useRoomBeastHitPoints: () => {} }));
vi.mock("@/lib/logic/active-states", () => ({ applyActiveStates: (pers: unknown) => pers }));
vi.mock("@/lib/run-when-idle", () => ({ runWhenIdle: (work: () => void) => work() }));
vi.mock("@/components/bestiary/CreatureStatblockCard", () => ({ CreatureStatblockCard: () => null }));
vi.mock("@/lib/components/characterSheet/slides/MainStatsSlide", () => ({ default: () => <button>Хіти</button> }));
vi.mock("@/lib/components/characterSheet/slides/SkillsSlide", () => ({ default: () => <button>Атлетика</button> }));
vi.mock("@/lib/components/characterSheet/slides/CombatSlide", () => ({ default: () => <button>Меч</button> }));
vi.mock("@/lib/components/characterSheet/slides/MagicSlide", () => ({ default: () => <button>Щит</button> }));
vi.mock("@/lib/components/characterSheet/slides/FeaturesSlide", () => ({ default: () => <button>Лють</button> }));

const { default: CharacterCarousel } = await import("@/lib/components/characterSheet/CharacterCarousel");

const SHEET_WIDTH = 391;

beforeEach(() => {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(SHEET_WIDTH);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openSheet() {
  const { container } = render(
    <CharacterCarousel pers={{ persId: 1, name: "Каель" } as PersWithRelations} spellcastingSources={[]} onPersUpdate={() => {}} groupedFeatures={null} isEmbedded />,
  );
  await screen.findByText("Атлетика");
  return container.querySelector<HTMLElement>(".swiper")!;
}

const findOpenTab = () => screen.getAllByRole("button").find((button) => button.className.includes("bg-indigo-500/20"))?.textContent;

describe("Лист не лишається зсунутим, коли браузер сам показує сусідній слайд", () => {
  it("Tab у сусідній слайд відкриває його цілком і повертає прокрутку", async () => {
    const carousel = await openSheet();
    carousel.scrollLeft = 286;
    act(() => screen.getByText("Атлетика").focus());

    await waitFor(() => expect(findOpenTab()).toBe("Навички"));
    expect(carousel.scrollLeft).toBe(0);
  });

  it("Shift+Tab повертає на попередній слайд", async () => {
    await openSheet();
    fireEvent.click(screen.getByRole("button", { name: "Навички" }));
    await waitFor(() => expect(findOpenTab()).toBe("Навички"));
    act(() => screen.getByText("Хіти").focus());

    await waitFor(() => expect(findOpenTab()).toBe("Головна"));
  });

  it("пошук на сторінці прокрутив карусель без фокуса — відкривається знайдений слайд", async () => {
    const carousel = await openSheet();
    carousel.scrollLeft = 286;
    fireEvent.scroll(carousel);

    await waitFor(() => expect(findOpenTab()).toBe("Навички"));
    expect(carousel.scrollLeft).toBe(0);
  });

  it("фокус на видимому слайді нічого не гортає", async () => {
    await openSheet();
    act(() => screen.getByText("Хіти").focus());

    expect(findOpenTab()).toBe("Головна");
  });
});
