// @vitest-environment jsdom
import { expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { BELOW_SLOT, findLabelPlaces, FOLDED_SLOT, HIDDEN_SLOT, OVER_BODIES, RIGHT_SLOT, SHORT_SLOTS, type LabelFrame, type LabelPlace, type LabelSpot } from "@/components/games/world3d/actors/label-slots";

/// Фігура 40×120, над нею табличка 80×26, коротка — 50×26. Хто нижче на екрані, той ближчий до камери.
const stand = (key: string, x: number, y: number, change: Partial<LabelSpot> = {}): LabelSpot => ({
  key, x, y, width: 80, shortWidth: 50, height: 26, distance: 20 - y / 100, headY: y + 8, rank: 0, isHero: false, slot: 0, body: { left: x - 20, right: x + 20, top: y, bottom: y + 120 }, ...change,
});
const FRAME: LabelFrame = { width: 800, height: 600, walls: [] };
const place = (frame: Partial<LabelFrame>, ...spots: LabelSpot[]) => findLabelPlaces(spots, { ...FRAME, ...frame });
const list = (...spots: LabelSpot[]) => Object.fromEntries([...place({}, ...spots)].map(([key, { slot }]) => [key, slot]));
const isShort = (slot: number) => slot >= SHORT_SLOTS && slot < FOLDED_SLOT;
const findRect = ({ slot, x, bottom }: LabelPlace, spot: LabelSpot) => {
  const [width, height] = slot >= FOLDED_SLOT ? [48, 4] : [isShort(slot) ? spot.shortWidth : spot.width, spot.height];
  return { key: spot.key, slot, left: x - width / 2, right: x + width / 2, top: bottom - height, bottom };
};
const readRects = (spots: LabelSpot[], frame: Partial<LabelFrame> = {}) => {
  const places = place(frame, ...spots);
  return spots.flatMap((spot) => (places.has(spot.key) ? [findRect(places.get(spot.key)!, spot)] : []));
};
type Box = LabelSpot["body"];
const isOver = (one: Box, other: Box) => one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top;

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

it("нема вільного місця — коротке імʼя лягає на дальшу фігуру, а повне — лише в того, хто вибраний", () => {
  const crowd = (rank: number, distance: number) => place({ height: 420 }, stand("back", 100, 200), stand("beside", 190, 200), stand("front", 120, 290, { rank, distance })).get("front")!.slot;
  expect(crowd(0, 17)).toBe(SHORT_SLOTS + OVER_BODIES);
  expect(crowd(1, 17)).toBe(OVER_BODIES);
});

it("на фігуру, ближчу до камери, лягає лише табличка вибраного; решта без місця — без імені", () => {
  const crowd = (change: Partial<LabelSpot>) => place({ height: 420 }, stand("back", 100, 200), stand("beside", 190, 200), stand("front", 120, 290, { distance: 30, ...change })).get("front")!.slot;
  expect(crowd({})).toBeGreaterThanOrEqual(FOLDED_SLOT);
  expect(crowd({ isHero: true })).toBeGreaterThanOrEqual(FOLDED_SLOT);
  expect(crowd({ rank: 1 })).toBe(2 * OVER_BODIES);
});

it("вибраний вибирає місце першим, за ним герої, тоді істоти", () => {
  expect(list(stand("a", 100, 200), stand("b", 150, 200, { rank: 3 }))).toEqual({ a: 1, b: 0 });
  expect(list(stand("creature:1", 100, 200), stand("hero:1", 150, 200, { isHero: true }))).toEqual({ "hero:1": 0, "creature:1": 1 });
});

it("пʼятеро впритул лишаються з іменами, хай і короткими, і жодне не лягає на інше", () => {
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

it("від короткого імені до повного табличка теж вертається лише із запасом", () => {
  const settle = (x: number, slot: number) => findLabelPlaces([stand("back", 100, 200), stand("beside", 245, 200), stand("front", x, 290, { slot })], { ...FRAME, height: 420 }).get("front")?.slot;
  expect(settle(159, 0)).toBe(SHORT_SLOTS);
  expect(settle(161, SHORT_SLOTS)).toBe(SHORT_SLOTS);
  expect(settle(161, 0)).toBe(0);
  expect(settle(171, SHORT_SLOTS)).toBe(0);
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
    const rects = readRects(crowd);
    const creatures = crowd.map((spot, at) => ({ spot, ...rects[at] })).filter(({ spot, slot }) => !spot.isHero && slot < FOLDED_SLOT);
    creatures.forEach((one, at) => creatures.slice(at + 1).forEach((other) => {
      const [across, down] = [one.left < other.right && one.right > other.left, one.top < other.bottom && one.bottom > other.top];
      const [byHead, byFeet] = across ? [one.spot.y - other.spot.y, one.bottom - other.bottom] : down ? [one.spot.x - other.spot.x, one.left + one.right - other.left - other.right] : [0, 0];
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

it("герой, якого ніхто не заступає, тримає імʼя, а згортається істота", () => {
  const crowd = Array.from({ length: 10 }, (_, at) => stand(String(at), 300 + at * 9, 200 + at * 9, { isHero: at > 6 }));
  const slots = list(...crowd);
  expect(["7", "8", "9"].every((key) => slots[key] < FOLDED_SLOT)).toBe(true);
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
  expect(list(...around, hidden).front).toBe(SHORT_SLOTS + RIGHT_SLOT);
  expect(list(...around, { ...hidden, shortWidth: 80 }).front).toBeGreaterThanOrEqual(FOLDED_SLOT);
  expect(list(...around, { ...hidden, isHero: true, rank: 1 }).front).toBe(OVER_BODIES);
});

it("і вибрані в тісноті імен одне одному не закривають: заклинання зачепило шістьох, а місця мало", () => {
  const crowd = Array.from({ length: 6 }, (_, at) => stand(String(at), 100 + at * 8, 60 + at * 8, { rank: 1 }));
  const rects = readRects(crowd, { width: 200, height: 160 }).filter(({ slot }) => slot < FOLDED_SLOT);
  expect(rects.length).toBeGreaterThan(0);
  for (const one of rects) for (const other of rects) if (one !== other) expect(one.left < other.right && one.right > other.left && one.top < other.bottom && one.bottom > other.top).toBe(false);
});

/// Стільки людей впритул, скільки буває в бою біля дверей: сітка 4×n через півтора метра, камера така, як у світі.
const SCREENS = [[844, 390], [390, 844]] as const;
const crowdAtDoor = (count: number, [width, height]: readonly [number, number], seed = 1): LabelSpot[] => {
  let state = seed;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  const camera = new PerspectiveCamera(width / height < 0.8 ? 54 : 42, width / height, 0.12, 420);
  camera.position.set(0, 9, 11);
  camera.lookAt(0, 0.5, 0);
  camera.updateMatrixWorld();
  return Array.from({ length: count }, (_, at) => {
    const foot = new Vector3((at % 4) * 1.5 - 2.25 + next() * 0.4, 0, Math.floor(at / 4) * 1.5 - 2 + next() * 0.4);
    const distance = camera.position.distanceTo(foot);
    const perMetre = (camera.projectionMatrix.elements[5] * height) / 2 / distance;
    const top = foot.clone().setY(1.7 + next() * 0.4).project(camera);
    const [x, y, feet] = [((top.x + 1) / 2) * width, ((1 - top.y) / 2) * height, ((1 - foot.clone().project(camera).y) / 2) * height];
    const half = 0.6 * perMetre;
    return { key: String(at).padStart(2, "0"), x, y, width: 80 + Math.round(next() * 60), shortWidth: 50 + Math.round(next() * 14), height: 26, distance, rank: { 3: 1, 5: 3, 6: 2 }[at] ?? 0, isHero: at % 3 === 0, slot: 0, headY: y + 0.2 * perMetre, body: { left: x - half, right: x + half, top: y, bottom: Math.max(feet + half / 2, y) } };
  });
};
const shake = (spots: LabelSpot[], next: () => number) => {
  const [across, down] = [next() * 4 - 2, next() * 4 - 2];
  return spots.map((spot) => ({ ...spot, x: spot.x + across, y: spot.y + down, headY: spot.headY + down, body: { left: spot.body.left + across, right: spot.body.right + across, top: spot.body.top + down, bottom: spot.body.bottom + down } }));
};
const settleCrowd = (crowd: LabelSpot[], frame: LabelFrame) => Array.from({ length: 6 }).reduce<LabelSpot[]>((spots) => {
  const places = findLabelPlaces(spots, frame);
  return spots.map((spot) => ({ ...spot, slot: places.get(spot.key)?.slot ?? HIDDEN_SLOT }));
}, crowd);
const denseCrowds = SCREENS.flatMap((screen) => Array.from({ length: 40 }, (_, seed) => ({ screen, seed: seed + 1 })));

it("дванадцятеро впритул на телефоні: імена не лягають одне на одне й на ближчих, а в активного, вибраного й наведеного вони є", () => {
  for (const { screen, seed } of denseCrowds) {
    const frame = { width: screen[0], height: screen[1], walls: [] };
    const spots = settleCrowd(crowdAtDoor(12, screen, seed), frame);
    const rects = readRects(spots, frame).filter(({ slot }) => slot !== HIDDEN_SLOT);
    rects.forEach((one, at) => rects.slice(at + 1).forEach((other) => expect(isOver(one, other)).toBe(false)));
    for (const spot of spots) {
      const rect = rects.find(({ key }) => key === spot.key);
      if (spot.rank) expect(rect?.slot).toBeLessThan(FOLDED_SLOT);
      else if (rect) for (const other of spots) if (spot.distance - other.distance > 0.5) expect(isOver(rect, other.body)).toBe(false);
    }
  }
});

it("камера тремтить на ±2 px — жодна табличка не блимає туди й назад", () => {
  const returned: string[] = [];
  for (const { screen, seed } of denseCrowds) {
    let state = seed;
    const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
    const frame = { width: screen[0], height: screen[1], walls: [] };
    let spots = settleCrowd(crowdAtDoor(12, screen, seed), frame);
    const still = spots;
    const left = new Set<string>();
    for (let step = 0; step < 50; step += 1) {
      const places = findLabelPlaces(shake(spots, next), frame);
      spots = still.map((spot, at) => {
        const slot = places.get(spot.key)?.slot ?? HIDDEN_SLOT;
        if (slot !== spots[at].slot) left.add(`${spot.key}:${spots[at].slot}`);
        if (left.has(`${spot.key}:${slot}`)) returned.push(`${screen.join("×")} №${seed}, крок ${step}: ${spot.key} на місце ${slot}`);
        return { ...spot, slot };
      });
    }
  }
  expect(returned).toEqual([]);
});
