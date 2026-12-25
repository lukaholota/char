// @vitest-environment jsdom
import { expect, it } from "vitest";
import { BELOW_SLOT, findLabelPlaces, FOLDED_SLOT, HIDDEN_SLOT, OVER_BODIES, RIGHT_SLOT, type LabelFrame, type LabelSpot } from "@/components/games/world3d/actors/label-slots";

/// Фігура 40×120, над нею табличка 80×26.
const stand = (key: string, x: number, y: number, change: Partial<LabelSpot> = {}): LabelSpot => ({
  key, x, y, width: 80, height: 26, headY: y + 8, rank: 0, isHero: false, slot: 0, body: { left: x - 20, right: x + 20, top: y, bottom: y + 120 }, ...change,
});
const FRAME: LabelFrame = { width: 800, height: 600, walls: [] };
const place = (frame: Partial<LabelFrame>, ...spots: LabelSpot[]) => findLabelPlaces(spots, { ...FRAME, ...frame });
const list = (...spots: LabelSpot[]) => Object.fromEntries([...place({}, ...spots)].map(([key, { slot }]) => [key, slot]));
const readRects = (spots: LabelSpot[], frame: Partial<LabelFrame> = {}) => [...place(frame, ...spots).values()].map(({ slot, x, bottom }) => ({ slot, left: x - 40, right: x + 40, top: bottom - 26, bottom }));

it("хто стоїть окремо, має табличку на місці", () => {
  expect(list(stand("a", 100, 200), stand("b", 300, 200))).toEqual({ a: 0, b: 0 });
});

it("дві таблички поруч не лягають одна на одну", () => {
  expect(list(stand("a", 100, 200), stand("b", 150, 200))).toEqual({ a: 0, b: 1 });
});

it("поки є вільне місце, табличка переднього не закриває заднього: стає збоку від своєї голови, а як і там хтось є — під ноги", () => {
  const [back, beside] = [stand("back", 100, 200), stand("beside", 200, 200)];
  for (const front of [stand("front", 120, 230), stand("front", 120, 290)]) {
    expect(list(back, front)).toEqual({ back: 0, front: RIGHT_SLOT });
    expect(list(back, beside, front)).toEqual({ back: 0, beside: 0, front: BELOW_SLOT });
  }
});

it("нема вільного місця — імʼя лягає на чужу фігуру, а не зникає", () => {
  expect(place({ height: 420 }, stand("back", 100, 200), stand("beside", 200, 200), stand("front", 120, 290)).get("front")?.slot).toBe(OVER_BODIES);
});

it("вибраний вибирає місце першим, за ним герої, тоді істоти", () => {
  expect(list(stand("a", 100, 200), stand("b", 150, 200, { rank: 3 }))).toEqual({ a: 1, b: 0 });
  expect(list(stand("creature:1", 100, 200), stand("hero:1", 150, 200, { isHero: true }))).toEqual({ "hero:1": 0, "creature:1": 1 });
});

it("пʼятеро впритул лишаються з іменами, і жодне не лягає на інше", () => {
  const spots = [stand("hero:a", 200, 200, { isHero: true }), stand("hero:b", 235, 215, { isHero: true }), stand("c", 170, 230), stand("d", 215, 260), stand("e", 255, 190)];
  const rects = readRects(spots);
  expect(rects).toHaveLength(5);
  expect(rects.every(({ slot }) => slot < FOLDED_SLOT)).toBe(true);
  rects.forEach((one, at) => rects.slice(at + 1).forEach((other) => {
    expect(one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top).toBe(false);
  }));
});

it("згортається лише той, кому місця нема навіть на чужих фігурах; зайва смужка зникає", () => {
  const crowd = Array.from({ length: 10 }, (_, at) => stand(String(at), 100 + at, 200));
  const slots = Object.values(list(...crowd));
  expect(slots.filter((slot) => slot < FOLDED_SLOT).length).toBeGreaterThanOrEqual(4);
  expect(slots).toContain(HIDDEN_SLOT);
});

it("під панель імʼя не ховається: відступає вбік, а хто сам за панеллю — без імені", () => {
  const walls = [{ left: 330, right: 390, top: 0, bottom: 400 }];
  expect(readRects([stand("a", 310, 200)], { walls })[0]).toMatchObject({ slot: 0, right: 330 });
  expect(place({ walls }, stand("a", 350, 200)).size).toBe(0);
  expect(readRects([stand("a", 310, 430)], { walls })[0]).toMatchObject({ slot: 0, right: 350 });
});

it("за край полотна табличка не виходить, а хто сам за краєм — без імені", () => {
  expect(readRects([stand("a", 10, 200)])[0]).toMatchObject({ slot: 0, left: 0 });
  expect(readRects([stand("a", 790, 200)])[0]).toMatchObject({ slot: 0, right: 800 });
  expect(readRects([stand("a", 100, -30)])[0]).toMatchObject({ slot: 0, top: 0 });
  expect(place({}, stand("a", -5, 200), stand("b", 100, -90)).size).toBe(0);
});

it("на межі табличка не тремтить: угору — одразу, назад — лише із запасом", () => {
  const settle = (x: number, slot: number) => list(stand("a", 100, 200), stand("b", x, 200, { slot })).b;
  expect(settle(179, 0)).toBe(1);
  expect(settle(181, 1)).toBe(1);
  expect(settle(181, 0)).toBe(0);
  expect(settle(191, 1)).toBe(0);
});

it("з чужої фігури на вільне місце табличка теж вертається лише із запасом", () => {
  const settle = (x: number, slot: number) => findLabelPlaces([stand("back", 100, 200), stand("beside", 245, 200), stand("front", x, 290, { slot })], { ...FRAME, height: 420 }).get("front")?.slot;
  expect(settle(159, 0)).toBe(OVER_BODIES);
  expect(settle(161, OVER_BODIES)).toBe(OVER_BODIES);
  expect(settle(161, 0)).toBe(0);
  expect(settle(171, OVER_BODIES)).toBe(0);
});

it("на краю панелі сховане імʼя вертається лише із запасом", () => {
  const isNamed = (x: number, slot: number) => place({ walls: [{ left: 330, right: 390, top: 0, bottom: 400 }] }, stand("a", x, 200, { slot })).size === 1;
  expect(isNamed(329, 0)).toBe(true);
  expect(isNamed(329, HIDDEN_SLOT)).toBe(false);
  expect(isNamed(319, HIDDEN_SLOT)).toBe(true);
});

const crowds = Array.from({ length: 300 }, (_, seed) => {
  let state = seed + 1;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  return Array.from({ length: 3 + Math.floor(next() * 5) }, (_, at) => stand(String(at), 250 + next() * 220, 180 + next() * 160, { isHero: next() < 0.4 }));
});

it("сусідні таблички істот стоять у порядку своїх голів", () => {
  for (const crowd of crowds) {
    const places = place({}, ...crowd);
    const creatures = crowd.filter(({ key, isHero }) => !isHero && places.get(key)!.slot < FOLDED_SLOT).map((spot) => ({ spot, ...places.get(spot.key)! }));
    creatures.forEach((one, at) => creatures.slice(at + 1).forEach((other) => {
      const [across, down] = [Math.abs(one.x - other.x) < 80, Math.abs(one.bottom - other.bottom) < 26];
      const [byHead, byFeet] = across ? [one.spot.y - other.spot.y, one.bottom - other.bottom] : down ? [one.spot.x - other.spot.x, one.x - other.x] : [0, 0];
      if (Math.abs(byHead) > 6) expect(Math.sign(byFeet)).toBe(Math.sign(byHead));
    }));
  }
});

it("нерухома юрба за кілька кадрів стає на місця й далі не блимає", () => {
  for (const crowd of crowds) {
    let spots = crowd;
    const step = () => {
      const places = place({}, ...spots);
      spots = spots.map((spot) => ({ ...spot, slot: places.get(spot.key)!.slot }));
      return spots.map(({ slot }) => slot).join();
    };
    Array.from({ length: 5 }, step);
    expect(step()).toBe(step());
  }
});

it("герой тримає імʼя, а згортається істота", () => {
  const crowd = Array.from({ length: 10 }, (_, at) => stand(String(at), 300 + at * 9, 200 + at * 9, { isHero: at < 3 }));
  const slots = list(...crowd);
  expect(["0", "1", "2"].every((key) => slots[key] < FOLDED_SLOT)).toBe(true);
  expect(Object.values(slots).some((slot) => slot >= FOLDED_SLOT)).toBe(true);
});

it("зсунута табличка має риску до своєї фігури, а та, що на місці, — ні", () => {
  const places = place({}, stand("back", 100, 200), stand("front", 120, 290), stand("near", 160, 202));
  expect(places.get("back")!.line).toBeNull();
  expect(places.get("front")!.line).toEqual({ x: 120, y: 418, toX: 120, toY: 410 });
  expect(places.get("near")!.line).toMatchObject({ toX: 160, toY: 210 });
  expect(place({}, stand("edge", 10, 200)).get("edge")!.line).toMatchObject({ toX: 10, toY: 208 });
});

it("у кого ноги за стіною, той не підписаний ні під ногами, ні поверх чужої фігури; герой імʼя тримає", () => {
  const around = [stand("back", 100, 200), stand("beside", 200, 200)];
  const hidden = stand("front", 120, 230, { hasHiddenFeet: true });
  expect(list(...around, { ...hidden, hasHiddenFeet: false }).front).toBe(BELOW_SLOT);
  expect(list(...around, hidden).front).toBeGreaterThanOrEqual(FOLDED_SLOT);
  expect(list(...around, { ...hidden, isHero: true, rank: 1 }).front).toBe(OVER_BODIES);
});

it("і вибрані в тісноті імен одне одному не закривають: заклинання зачепило шістьох, а місця мало", () => {
  const crowd = Array.from({ length: 6 }, (_, at) => stand(String(at), 100 + at * 8, 60 + at * 8, { rank: 1 }));
  const rects = readRects(crowd, { width: 200, height: 160 }).filter(({ slot }) => slot < FOLDED_SLOT);
  expect(rects.length).toBeGreaterThan(0);
  for (const one of rects) for (const other of rects) if (one !== other) expect(one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top).toBe(false);
});
