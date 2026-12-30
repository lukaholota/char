import { describe, expect, it } from "vitest";
import { buildGroundCover, findClearView, findDeadZone, findNextLevel, findPanReach, findSeeingArm, findPitView, findRiseSpeed, findSmoothHeight, findSmoothRadius, OPEN_VIEW, type Arm, type HeightFinder } from "@/rules/world3d/camera-height";
import { DEFAULT_WORLD_SETTINGS, type WorldNode, type WorldSettings } from "@/rules/world3d/nodes";

const FLAT: HeightFinder = () => 0;
/// Урвище 8 м: плато на заході, низ на сході.
const CLIFF: HeightFinder = (x) => (x < 0 ? 8 : 0);
const buildRidge = (from: number, to: number, top: number): HeightFinder => (_, z) => (z > from && z < to ? top : 0);
/// Камера стоїть у бік +z від цілі.
const buildArm = (arm: Partial<Arm> = {}): Arm => ({ target: { x: 0, y: 0.9, z: 0 }, yaw: 0, pitch: 0.5, distance: 20, ...arm });
const KNEES = 0.3;

/// Чи бачить камера коліна героя після поправки.
function seesHero(findHeight: HeightFinder, arm: Arm, knees = KNEES): boolean {
  const { lift, share } = findClearView(findHeight, arm, knees);
  const [flat, high] = [Math.cos(arm.pitch) * arm.distance * share, arm.target.y + lift + Math.sin(arm.pitch) * arm.distance * share];
  return Array.from({ length: 200 }, (_, step) => (step + 1) / 200).every((part) => knees + (high - knees) * part > (findHeight(0, flat * part) ?? -Infinity));
}

describe("згладжена земля", () => {
  it("радіус, мертва зона й швидкість ростуть із відстанню камери в сталих межах", () => {
    expect([3.2, 8, 24, 78].map(findSmoothRadius)).toEqual([3, 4, 8, 14]);
    expect([3.2, 24, 78].map(findDeadZone)).toEqual([0.15, 0.48, 0.8]);
    expect([3.2, 24, 60].map(findRiseSpeed)).toEqual([4, expect.closeTo(9.6), 24]);
  });

  it("рівна земля лишається рівною, а сходинка стає схилом", () => {
    expect(findSmoothHeight(FLAT, 3, 4, 8)).toBe(0);
    const walk = Array.from({ length: 41 }, (_, step) => findSmoothHeight(CLIFF, step - 20, 0, 8)!);
    expect([walk[0], walk[40]]).toEqual([8, 0]);
    walk.slice(1).forEach((height, index) => expect(height).toBeLessThanOrEqual(walk[index]));
    expect(walk.filter((height) => height > 0.5 && height < 7.5).length).toBeGreaterThan(8);
  });

  it("погляд не провалюється під вузький гребінь, на якому стоїть", () => {
    const spike: HeightFinder = (x, z) => (Math.hypot(x, z) < 1 ? 6 : 0);
    expect(findSmoothHeight(spike, 0, 0, 8)).toBeCloseTo(5.3);
  });

  it("за краєм мапи висоти нема, а край поруч середньої не псує", () => {
    const edged: HeightFinder = (x) => (x > 0 ? null : 5);
    expect(findSmoothHeight(edged, 1, 0, 4)).toBeNull();
    expect(findSmoothHeight(edged, -1, 0, 4)).toBe(5);
  });
});

describe("погляд над рельєфом", () => {
  it("рівна земля нічого не міняє", () => {
    expect(findClearView(FLAT, buildArm(), null)).toEqual(OPEN_VIEW);
    expect(findClearView(FLAT, buildArm(), KNEES)).toEqual(OPEN_VIEW);
    expect(findClearView(() => null, buildArm(), KNEES)).toEqual(OPEN_VIEW);
  });

  it("гребінь під променем піднімає погляд рівно настільки, щоб промінь його минув", () => {
    const { lift, share } = findClearView(buildRidge(8, 12, 9), buildArm(), null);
    expect(share).toBe(1);
    expect(lift).toBeGreaterThan(9 - 0.9 - 12 * Math.tan(0.5));
    expect(lift).toBeLessThan(9.3 - 0.9 - 8 * Math.tan(0.5));
  });

  it("гребінь росте плавно з наближенням до цілі, без стрибка біля неї", () => {
    const lifts = Array.from({ length: 60 }, (_, step) => findClearView(buildRidge(step * 0.1, step * 0.1 + 3, 5), buildArm(), null).lift);
    lifts.slice(1).forEach((lift, index) => expect(Math.abs(lift - lifts[index])).toBeLessThan(1.5));
  });

  it("героя за пагорбом видно: камера піднімається, відстань та сама", () => {
    const [ridge, arm] = [buildRidge(6, 9, 4.6), buildArm()];
    expect(findClearView(ridge, arm, KNEES)).toEqual({ lift: expect.any(Number), share: 1, pitch: 0 });
    expect(findClearView(ridge, arm, KNEES).lift).toBeGreaterThan(0);
    expect(seesHero(ridge, arm)).toBe(true);
  });

  it("за крутою скелею камера підходить до героя, а не дивиться крізь неї", () => {
    const [cliff, arm] = [buildRidge(8, 99, 14), buildArm()];
    const { share } = findClearView(cliff, arm, KNEES);
    expect(share * 20 * Math.cos(0.5)).toBeGreaterThan(6.5);
    expect(share * 20 * Math.cos(0.5)).toBeLessThan(8);
    expect(seesHero(cliff, arm)).toBe(true);
  });

  it("героя впритул під урвищем не показати за сталого нахилу: кадр лишається здалеку", () => {
    expect(findClearView(buildRidge(1, 99, 14), buildArm(), KNEES)).toEqual(OPEN_VIEW);
  });

  it("погляд майже згори рахує той самий рельєф без нескінченностей", () => {
    const { lift, share } = findClearView(buildRidge(1, 99, 3), buildArm({ pitch: 1.484 }), KNEES);
    expect([Number.isFinite(lift), share]).toEqual([true, 1]);
  });
});

describe("погріб", () => {
  /// Яма 3 м завглибшки, прямовисний край за два метри від цілі.
  const pit: HeightFinder = (_, z) => (z < 2 ? 0 : 3);

  it("за край зазирає крутіше, решту погляду не чіпає", () => {
    const { pitch, ...rest } = findPitView(pit, buildArm(), KNEES);
    expect(rest).toEqual({ lift: 0, share: 1 });
    expect(pitch).toBeGreaterThan(Math.atan((3 - KNEES) / 2));
    expect(pitch).toBeLessThanOrEqual(1.4);
  });

  it("дно, яке видно й так, нахилу не міняє", () => {
    expect(findPitView(pit, buildArm({ yaw: Math.PI }), KNEES)).toEqual(OPEN_VIEW);
    expect(findPitView(pit, buildArm({ pitch: 1.2 }), KNEES)).toEqual(OPEN_VIEW);
  });
});

describe("ковдра над землею", () => {
  const AREA = { minX: -20, minZ: -10, maxX: 20, maxZ: 10 };

  it("ніде не нижча за землю і ніде не крутіша за сталий схил", () => {
    const cover = buildGroundCover(AREA, 0.5, CLIFF);
    for (let x = -20; x <= 20; x += 0.25) {
      expect(cover(x, 3)).toBeGreaterThanOrEqual(CLIFF(Math.ceil(x * 2) / 2, 3)! - 1e-4);
      expect(Math.abs(cover(x, 3) - cover(Math.max(-20, x - 0.25), 3))).toBeLessThanOrEqual(0.6 * 0.25 + 1e-3);
    }
    expect([cover(-10, 0), cover(20, 0)]).toEqual([8, 0]);
  });

  it("схил розходиться від вершини на всі боки", () => {
    const cover = buildGroundCover(AREA, 1, (x, z) => (x === 0 && z === 0 ? 5 : 0));
    for (const [x, z] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) expect(cover(x, z)).toBeCloseTo(2.6, 4);
    for (const [x, z] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) expect(cover(x, z)).toBeCloseTo(5 - 3 * Math.SQRT2 * 0.6, 4);
  });

  it("за краєм тримає висоту краю, а велика мапа не дрібніша за 256 кроків", () => {
    expect(buildGroundCover(AREA, 1, CLIFF)(-90, 60)).toBe(8);
    let looks = 0;
    buildGroundCover({ minX: 0, minZ: 0, maxX: 1000, maxZ: 1000 }, 0.5, () => { looks += 1; return 0; });
    expect(looks).toBe(257 * 257);
  });

  it("дірка в рельєфі позичає висоту сусідів", () => {
    const cover = buildGroundCover(AREA, 1, (x) => (x > 5 ? null : 4));
    expect(cover(10, 0)).toBeCloseTo(1, 4);
  });
});

describe("погляд «Ближче»", () => {
  const arm: Arm = { target: { x: 0, y: 1, z: 0 }, yaw: 0, pitch: 0.6, distance: 12 };

  it("над рівним полем лишає обраний бік і нахил", () => {
    expect(findSeeingArm(() => 0, arm, 2)).toEqual(arm);
  });

  it("за кручею спершу дивиться крутіше, а під стрімкою обходить її", () => {
    const cliff = (height: number): HeightFinder => (_x, z) => (z > 4 ? height : 0);
    expect(findSeeingArm(cliff(6), arm, 2)).toMatchObject({ yaw: 0, pitch: 1.15 });
    const around = findSeeingArm(cliff(40), arm, 2);
    expect(Math.cos(around.yaw)).toBeLessThan(0.71);
  });

  it("у колодязі дивиться майже прямовисно", () => {
    const well: HeightFinder = (x, z) => (Math.hypot(x, z) > 2.5 ? 40 : 0);
    expect(findSeeingArm(well, arm, 1).pitch).toBe(1.4);
  });
});

describe("куди веде «вище» й «нижче»", () => {
  it("на поверхах ходить між опорами", () => {
    expect([findNextLevel([0, 3000, 6000], 0, 1, 120_000), findNextLevel([0, 3000, 6000], 6000, -1, 120_000)]).toEqual([3000, 3000]);
    expect(findNextLevel([0, 500], 0, -1, 120_000)).toBeUndefined();
  });

  it("без опори вище піднімається на 10 футів, доки не впреться в межу світу", () => {
    expect([findNextLevel([0], 0, 1, 120_000), findNextLevel([0], 119_000, 1, 120_000), findNextLevel([0], 120_000, 1, 120_000)]).toEqual([3048, 120_000, undefined]);
  });

  it("з повітря спускається на крок, але не крізь опору", () => {
    expect([findNextLevel([0], 9144, -1, 120_000), findNextLevel([0, 5000], 7000, -1, 120_000), findNextLevel([], 7000, -1, 120_000)]).toEqual([6096, 5000, undefined]);
  });
});

describe("як далеко ходить погляд", () => {
  const reach = (nodes: WorldNode[], settings: Partial<WorldSettings> = {}) => findPanReach({ nodes, settings: { ...DEFAULT_WORLD_SETTINGS, ...settings } });
  const block = (x: number): WorldNode => ({ id: "b", kind: "block", at: [x, 0, 0], yaw: 0, size: [2000, 1000, 2000], material: "stone", shape: "box" });

  it("у порожньому світі 90 м, а з побудованим — трохи далі за нього й за мапу", () => {
    expect([reach([]), reach([block(10_000)]), reach([block(-300_000)])]).toEqual([90, 30, 313]);
    expect(reach([], { underlay: { size: [200_000, 100_000], center: [150_000, 0], y: 0, shownTo: "gm" } })).toBe(262);
  });
});
