// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MapTargetingPanel } from "@/components/games/MapTargeting";
import { createWorldHudStore, type AimCard, type TargetCard } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { LowStrip } from "@/components/games/world3d/LowStrip";
import { WorldCards } from "@/components/games/world3d/WorldCards";
import { useMapTargetingStore, type MapTargeting } from "@/lib/components/game/map-targeting";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/components/games/world3d/actors/frame-duel", () => ({ frameDuel: vi.fn() }));
vi.mock("@/components/games/CombatTracker", () => ({ useShareMapPick: () => {} }));
vi.mock("@/components/games/world3d/ZoneCards", () => ({ ZoneCards: () => null }));
vi.mock("@/components/games/world3d/loot/LootRequests", () => ({ LootRequests: () => null }));
vi.mock("@/components/games/world3d/loot/LootCard", () => ({ LootCard: () => null }));
vi.mock("@/components/games/world3d/MechanismCards", () => ({ MechanismCards: () => null }));
vi.mock("@/components/games/world3d/PersonCard", () => ({ PersonCard: () => null }));
vi.mock("@/components/games/world3d/WorldStatblock", () => ({ WorldStatblock: () => null }));
vi.mock("@/components/games/world3d/BudgetButtons", () => ({ BudgetButtons: () => null }));

vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
const resolve = vi.fn();
const aim = { confirm: vi.fn(), cancel: vi.fn(), lift: vi.fn(), toggle: vi.fn(), pinPoint: vi.fn() };
const session = { hands: { press: vi.fn() }, aim, wake: () => {} } as unknown as WorldSession;
const VIEW = { id: 1, myRole: "PLAYER", creatures: [{ id: 7, label: "Гоблін" }, { id: 8, label: "Огр" }], participants: [], members: [{ persId: 5, persName: "Каель" }, { persId: 6, persName: "Торвальд" }], myPersIds: [5] } as unknown as GameSessionView;
const target = (picks: number[], maxPicks = 1) => ({ sessionId: 1, roll: { title: "Атака заклинанням" }, maxPicks, picks: picks.map((creatureId) => ({ creatureId })), isHeal: false, resolve }) as unknown as MapTargeting;
const NOTES: TargetCard = { name: "Гоблін", facts: ["15 фт"], advantages: [], disadvantages: ["ціль лежить"], warnings: ["За укриттям"] };

function showCards(state: { targeting?: MapTargeting; aim?: Partial<AimCard>; targetCard?: TargetCard }) {
  const hud = createWorldHudStore();
  hud.setState({ targetCard: state.targetCard ?? null, aim: state.aim ? ({ name: "Вогнекуля", save: "рятунок Спр", isPlaced: false, distanceMm: null, heightMm: 0, canTurn: false, wall: null, obstacle: null, warning: null, moveFeet: null, targets: [], ...state.aim } as AimCard) : null });
  useMapTargetingStore.setState({ targeting: state.targeting ?? null });
  return render(<WorldCards view={VIEW} session={session} hud={hud} sheet={{ isWide: false, canOpen: () => false, open: vi.fn(), openPicked: vi.fn() }} />);
}

afterEach(() => { cleanup(); vi.clearAllMocks(); useMapTargetingStore.setState({ targeting: null }); });

it("вибір цілі на будь-якому екрані — смуга з трьома кнопками, без повної панелі", () => {
  showCards({ targeting: target([]) });
  const strip = screen.getByRole("region", { name: "Атака заклинанням" });
  expect(strip.querySelector("[role=status]")!.textContent).toBe("Атака заклинанням · Торкніться цілі");
  expect([...strip.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(["Без цілі", "Кинути", "Закрити інструмент"]);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Кинути" }).disabled).toBe(true);
  expect(strip.textContent).not.toContain("Торкніться фігури");
});

it("обрана ціль: імʼя, відстань і найважливіша нотатка в рядку, решта за дотиком", () => {
  showCards({ targeting: target([7]), targetCard: NOTES });
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Кинути" }).disabled).toBe(false);
  const text = screen.getByRole("button", { name: /Гоблін · 15 фт.*За укриттям · Перешкода: ціль лежить/ });
  expect(screen.queryByRole("list", { name: "Обрані цілі" })).toBeNull();
  fireEvent.click(text);
  expect(text.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("list", { name: "Обрані цілі" })).toBeTruthy();
});

it("ступінь укриття й КБ стоять першими в підказці, і вона переноситься, а не обрізається", () => {
  const cover = "половинне укриття (+2 до КБ)";
  showCards({ targeting: target([7]), targetCard: { ...NOTES, facts: ["19 фт", "у межах дальності"], cover } });
  const strip = screen.getByRole("button", { name: /Гоблін · 19 фт · у межах дальності/ });
  const note = screen.getByText(`${cover} · За укриттям · Перешкода: ціль лежить`);
  expect(note.className).toContain("line-clamp-2");
  expect(note.className).not.toContain("truncate");
  fireEvent.click(strip);
  expect(screen.getByText(`19 фт · у межах дальності · ${cover}`)).toBeTruthy();
});

it("кілька зарядів: рядок каже, скількох ще бракує", () => {
  showCards({ targeting: target([7, 8], 3) });
  expect(screen.getByRole("button", { name: "Обрано 2 з 3: Гоблін, Огр" })).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Ще 1" }).disabled).toBe(true);
});

it("Escape і хрестик скасовують вибір", () => {
  showCards({ targeting: target([]) });
  fireEvent.keyDown(window, { key: "Escape" });
  expect(useMapTargetingStore.getState().targeting).toBeNull();
});

it("зона: чаклувати можна одразу з рядка, свої під ударом названі", () => {
  showCards({ aim: { isPlaced: true, distanceMm: 3048, targets: [{ key: "creature:7", name: "Гоблін", tone: "foe", isSkipped: false }, { key: "hero:1", name: "Торвальд", tone: "ally", isSkipped: false }] } });
  expect(screen.getByRole("button", { name: /Вогнекуля.*Зачепить своїх: Торвальд/ })).toBeTruthy();
  expect(screen.queryByRole("list", { name: "Цілі" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Чаклувати: цілей 2" }));
  expect(aim.confirm).toHaveBeenCalledOnce();
});

it("доки місця не вибрано, рядок каже, що робити, а чаклувати не дає", () => {
  showCards({ aim: { targets: [{ key: "creature:7", name: "Гоблін", tone: "foe", isSkipped: false }] } });
  expect(screen.getByRole("button", { name: /Вогнекуля.*Торкніться місця\. рятунок Спр/ })).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /Чаклувати/ }).disabled).toBe(true);
});

it("зайву ціль зони прибирають за дотиком до рядка", () => {
  showCards({ aim: { isPlaced: true, targets: [{ key: "creature:7", name: "Гоблін", tone: "foe", isSkipped: false }] } });
  fireEvent.click(screen.getByRole("button", { name: /Вогнекуля/ }));
  fireEvent.click(screen.getByRole("button", { name: "Гоблін" }));
  expect(aim.toggle).toHaveBeenCalledWith("creature:7");
});

it("розкрита смуга підказку не повторює: вона вже в подробицях, а читач екрана чує її далі", () => {
  showCards({ aim: { isPlaced: true, targets: [{ key: "hero:1", name: "Торвальд", tone: "ally", isSkipped: false }] } });
  const strip = screen.getByRole("region", { name: "Вогнекуля" });
  const hint = "Зачепить своїх: Торвальд";
  const countShown = () => screen.getAllByText(hint, { exact: true }).length;
  expect(countShown()).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: /Вогнекуля/ }));
  expect(countShown()).toBe(1);
  expect(strip.querySelector("[role=status]")!.textContent).toContain(hint);
  fireEvent.click(screen.getByRole("button", { name: /Вогнекуля/ }));
  expect(countShown()).toBe(1);
});

it("ціль прибрали, поки смуга розкрита: подробиць нема, тож підказка вертається в рядок", () => {
  const note = { text: "За укриттям", tone: "" };
  const { rerender } = render(<LowStrip title="Удар" headline="Гоблін" note={note} details={<p>Подробиці</p>} onClose={() => {}}>{null}</LowStrip>);
  fireEvent.click(screen.getByRole("button", { name: /Гоблін/ }));
  expect(screen.queryByText("За укриттям")).toBeNull();
  rerender(<LowStrip title="Удар" headline="Удар" note={note} onClose={() => {}}>{null}</LowStrip>);
  expect(screen.getByText("За укриттям")).toBeTruthy();
});

it("стіна: точку ставлять із рядка, форма й висота — за дотиком", () => {
  showCards({ aim: { name: "Вогняна стіна", wall: { forms: [{ key: "a", name: "Пряма" }, { key: "b", name: "Коло" }], formKey: "a", isRound: false, points: 0, leftMm: 18288, sides: [], sideKey: "left" } as never } });
  expect(screen.queryByRole("button", { name: /Чаклувати/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Поставити точку" }));
  expect(aim.pinPoint).toHaveBeenCalledOnce();
  expect(screen.queryByRole("radiogroup", { name: "Форма стіни" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Вогняна стіна/ }));
  expect(screen.getByRole("radiogroup", { name: "Форма стіни" })).toBeTruthy();
});

it("пласка мапа смуги не має: її панель лишилась, як була", () => {
  render(<MapTargetingPanel view={VIEW} targeting={target([])} />);
  expect(screen.getByRole("region", { name: "Ціль: Атака заклинанням" }).textContent).toBe("Ціль: Атака заклинаннямТоркніться токена, у кого летить кидок.Ціль ще не обранаСкасуватиБез ціліКинути");
});

it("ціллю атаки став власний герой: гра дозволяє, але каже про це", () => {
  const strike = (persId: number, change: object = {}) => ({ ...target([]), picks: [{ persId }], ...change }) as MapTargeting;
  showCards({ targeting: strike(5) });
  expect(screen.getByRole("button", { name: /Каель.*Це ваш герой/ })).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Кинути" }).disabled).toBe(false);
  for (const targeting of [strike(6), strike(5, { isHeal: true }), strike(5, { roll: { title: "Кігті", rollerCreatureId: 7 } })]) {
    cleanup();
    showCards({ targeting });
    expect(screen.queryByText(/Це ваш герой/)).toBeNull();
  }
});
