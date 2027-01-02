// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as slots from "@/components/games/world3d/actors/label-slots";
import { LabelLayout } from "@/components/games/world3d/actors/label-layout";
import { ActorLabel, shortenName } from "@/components/games/world3d/actors/actor-label";

const FRAME = { width: 800, height: 600, walls: [] };
const stand = (key: string, x: number): slots.LabelSpot => ({ key, x, y: 200, width: 80, shortWidth: 50, height: 26, distance: 10, headY: 208, rank: 0, isHero: false, slot: 0, body: { left: x - 20, right: x + 20, top: 200, bottom: 320 } });

let choose: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  choose = vi.spyOn(slots, "findLabelPlaces");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/// Як у світі: таблички памʼятають свої місця, а прохання розкласти ще раз приходить і без нового кадру.
function openLayout(...start: slots.LabelSpot[]) {
  let spots = start;
  let places = new Map<string, slots.LabelPlace>();
  const arrange = () => {
    places = layout.arrange(spots, FRAME);
    spots = spots.map((spot) => ({ ...spot, slot: places.get(spot.key)?.slot ?? slots.HIDDEN_SLOT }));
  };
  const layout = new LabelLayout(arrange);
  arrange();
  return { layout, arrange, read: (key: string) => places.get(key)!, move: (key: string, x: number) => { spots = spots.map((spot) => (spot.key === key ? { ...stand(key, x), slot: spot.slot } : spot)); arrange(); } };
}

it("камера їде секунду по 60 кадрів — місця вибираємо не більше пʼяти разів на секунду, а табличка їде за фігурою щокадру", () => {
  const { move, read } = openLayout(stand("a", 100), stand("b", 500));
  choose.mockClear();
  for (let frame = 1; frame <= 60; frame += 1) {
    vi.advanceTimersByTime(1000 / 60);
    move("a", 100 + frame);
    expect(read("a").x).toBe(100 + frame);
  }
  expect(choose.mock.calls.length).toBeGreaterThanOrEqual(4);
  expect(choose.mock.calls.length).toBeLessThanOrEqual(5);
});

it("ніщо не рухається — місць не вибираємо", () => {
  const { arrange } = openLayout(stand("a", 100), stand("b", 500));
  choose.mockClear();
  for (let frame = 0; frame < 60; frame += 1) {
    vi.advanceTimersByTime(1000 / 60);
    arrange();
  }
  expect(choose).not.toHaveBeenCalled();
});

it("рух спинився раніше, ніж настав час вибирати, — останнє місце все одно правильне", () => {
  const { move, read } = openLayout(stand("a", 100), stand("b", 500));
  vi.advanceTimersByTime(50);
  move("b", 150);
  expect(read("b").slot).toBe(0);
  vi.advanceTimersByTime(200);
  expect(read("b").slot).not.toBe(0);
  vi.advanceTimersByTime(1000);
  expect(vi.getTimerCount()).toBe(0);
});

it("світ закрили — відкладеного вибору не лишається", () => {
  const { layout, move } = openLayout(stand("a", 100), stand("b", 500));
  move("b", 150);
  layout.stop();
  expect(vi.getTimerCount()).toBe(0);
});

it("коротке імʼя — перше слово, а номер лишається", () => {
  expect(["Каель Вейр", "Гоблін-лучник 2", "Гоблін 3", "Тінемисливець", "Орк", "Кирило, переписувач"].map(shortenName)).toEqual(["Каель", "Гоблін 2", "Гоблін 3", "Тінеми…", "Орк", "Кирило"]);
});

it("риска пізнішої таблички не перекреслює імені ранішої", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const room = document.createElement("div");
  const overlay = room.appendChild(document.createElement("div"));
  const labels = [new ActorLabel(overlay), new ActorLabel(overlay)];
  expect([...overlay.children].map((element) => (element.childElementCount ? "табличка" : "риска"))).toEqual(["риска", "риска", "табличка", "табличка"]);
  labels.forEach((label) => label.remove());
  expect(overlay.childElementCount).toBe(0);
});
