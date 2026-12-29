import { describe, expect, it } from "vitest";
import { addOpening, changeOpening, cutSlab, findSlabHole, findWallPlace, fitOpening, isDoorPreset, OPENING_PRESETS, removeOpening, type OpeningPreset } from "@/rules/world3d/edit/openings";
import { listSnapAnchors, snapDirection, snapPoint, snapToGrid, snapValue } from "@/rules/world3d/edit/snap";
import { buildCrate, buildTestSlab, buildTestWall, createIds } from "./helpers";

describe("отвори", () => {
  it("двері від вікна відрізняє поріг: крізь двері, ворота й арку ходять", () => {
    expect((Object.keys(OPENING_PRESETS) as OpeningPreset[]).filter(isDoorPreset)).toEqual(["door", "gate", "arch"]);
  });
  it("двері стають у стіну й не лізуть за край", () => {
    const added = addOpening(buildTestWall("w"), "door", 2900, createIds())!;
    expect(added.wall.openings[0]).toMatchObject({ kind: "door", at: 2250, width: 1200, sill: 0 });
  });
  it("другий отвір відсувається від першого", () => {
    const ids = createIds();
    const first = addOpening(buildTestWall("w"), "door", 0, ids)!.wall;
    const second = addOpening(first, "window", 200, ids)!.wall.openings[1];
    expect(Math.abs(second.at) - second.width / 2 - 600).toBeGreaterThanOrEqual(149);
  });
  it("отвір ріжеться під низьку стіну, а в надто коротку не стає", () => {
    expect(fitOpening({ size: [6000, 1500, 300], openings: [] }, { id: "o", kind: "window", at: 0, width: 1000, height: 1200, sill: 950 })).toMatchObject({ sill: 950, height: 550 });
    expect(addOpening(buildTestWall("w", { size: [350, 3000, 300] }), "door", 0, createIds())).toBeNull();
    expect(addOpening(buildTestWall("w", { top: "rail" }), "door", 0, createIds())).toBeNull();
    const full = buildTestWall("w", { openings: Array.from({ length: 12 }, (_, index) => ({ id: `o${index}`, kind: "arch" as const, at: 0, width: 100, height: 100, sill: 0 })) });
    expect(addOpening(full, "door", 0, createIds())).toBeNull();
  });
  it("зміни прибирають несумісні прапорці", () => {
    const wall = addOpening(buildTestWall("w"), "door", 0, () => "d")!.wall;
    const barred = changeOpening(changeOpening(wall, "d", { isOpen: true })!, "d", { isBarred: true, isSecret: true })!;
    expect(barred.openings[0]).toMatchObject({ isBarred: true, isSecret: true });
    expect("isOpen" in barred.openings[0]).toBe(false);
    expect("isSecret" in changeOpening(barred, "d", { kind: "arch" })!.openings[0]).toBe(false);
    expect(changeOpening(wall, "нема", {})).toBeNull();
    expect(removeOpening(wall, "d").openings).toEqual([]);
  });
  it("петлі й стулки мають лише двері, а дві стулки петель не вибирають", () => {
    const wall = addOpening(buildTestWall("w"), "door", 0, () => "d")!.wall;
    const chosen = changeOpening(wall, "d", { hinge: "right", swing: "in", leaves: 1 })!;
    expect(chosen.openings[0]).toMatchObject({ hinge: "right", swing: "in", leaves: 1 });
    expect(changeOpening(chosen, "d", { leaves: 2 })!.openings[0]).toEqual({ ...wall.openings[0], swing: "in", leaves: 2 });
    expect(changeOpening(chosen, "d", { kind: "window" })!.openings[0]).toEqual({ ...wall.openings[0], kind: "window" });
    expect(changeOpening(chosen, "d", { hinge: undefined, swing: undefined, leaves: undefined })!.openings).toEqual(wall.openings);
  });
  it("місце на стіні рахує поворот", () => expect(findWallPlace(buildTestWall("w", { yaw: 90, at: [1000, 0, 0] }), [1000, 0, -700])).toBe(700));
  it("проріз лишається в межах перекриття", () => {
    expect(findSlabHole(buildTestSlab("s"), { center: [4000, 0, 0], size: [2000, 100, 1000], yaw: 0 })).toEqual({ x: 3500, z: 0, w: 1000, d: 1000 });
    expect(findSlabHole(buildTestSlab("s"), { center: [40_000, 0, 0], size: [2000, 100, 1000], yaw: 0 })).toBeNull();
    expect(cutSlab(buildTestSlab("s", { yaw: 90 }), { center: [0, 0, 0], size: [2000, 100, 1000], yaw: 0 })?.holes).toEqual([{ x: 0, z: 0, w: 1000, d: 2000 }]);
    expect(cutSlab(buildTestSlab("s", { holes: Array.from({ length: 12 }, () => ({ x: 0, z: 0, w: 20, d: 20 })) }), { center: [0, 0, 0], size: [2000, 100, 1000], yaw: 0 })).toBeNull();
  });
});

describe("прилипання", () => {
  const anchors = listSnapAnchors([buildTestWall("w"), buildTestSlab("s", { at: [0, 3000, 0] }), buildCrate("c")], 0);
  it("бачить кінці стін лише свого рівня", () => {
    expect(anchors.map(({ point }) => point[0]).sort((a, b) => a - b)).toEqual([-3000, 3000]);
    expect(listSnapAnchors([buildTestSlab("s")], 0)).toHaveLength(4);
  });
  it("кут → вісь → сітка → вільно", () => {
    const plan = { stepFeet: 5, anchors, reachMm: 400 };
    expect(snapPoint([3100, 0, 90], plan)).toMatchObject({ point: [3000, 0, 0], kind: "anchor" });
    expect(snapPoint([3100, 0, 4000], plan)).toMatchObject({ point: [3000, 0, 4572], kind: "line" });
    expect(snapPoint([700, 0, 8000], plan)).toMatchObject({ point: [0, 0, 7620], kind: "grid" });
    expect(snapPoint([700, 0, 8000], { ...plan, from: [650, 0, 0] })).toMatchObject({ point: [650, 0, 7620], kind: "line" });
    expect(snapPoint([700.4, 0, 8000], { ...plan, isFree: true })).toMatchObject({ point: [700, 0, 8000], kind: "free" });
  });
  it("крок сітки й кута", () => {
    expect(snapToGrid([700, 12, 800], 5)).toEqual([0, 12, 1524]);
    expect(snapValue(7.4, 0)).toBe(7);
    expect(snapDirection([0, 0, 0], [1000, 0, 60], 45)).toEqual([1002, 0, 0]);
  });
});
