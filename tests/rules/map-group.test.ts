import { describe, expect, it } from "vitest";
import { GROUP_MOVE_LIMIT, addRotation, changeGroupKeys, collectKeysInRect, collectMapGroups, changeMapGroups, parseGroupedKeys, findPointsMean, findPartySpots, findGroupFrame, isPointInRect, parseGroupMoves, parseMapTokenMoves, parsePositionMoves, shiftGroup, findIdInGroupKey, turnAroundPivot } from "@/rules/map-group";
import { OFF_MAP_REACH } from "@/rules/game-map";

const rect = { x: 0.2, y: 0.2, width: 0.3, height: 0.3 };

describe("map group selection", () => {
  it("counts points on the frame edge as inside", () => {
    expect(isPointInRect({ x: 0.2, y: 0.5 }, rect)).toBe(true);
    expect(isPointInRect({ x: 0.51, y: 0.3 }, rect)).toBe(false);
    expect(isPointInRect({ x: 0.3, y: 0.1 }, rect)).toBe(false);
  });

  it("collects only items whose centre is in the frame", () => {
    const items = [
      { key: "hero-1", position: { x: 0.3, y: 0.3 } },
      { key: "creature-2", position: { x: 0.9, y: 0.9 } },
      { key: "creature-3", position: { x: 0.45, y: 0.25 } },
    ];
    expect(collectKeysInRect(items, rect)).toEqual(["hero-1", "creature-3"]);
  });

  it("adds with Shift, removes with Ctrl or ⌘ and replaces without a key", () => {
    expect(changeGroupKeys(["hero-1"], ["hero-1", "creature-2"], "add")).toEqual(["hero-1", "creature-2"]);
    expect(changeGroupKeys(["hero-1", "creature-2", "creature-3"], ["creature-2", "creature-9"], "remove")).toEqual(["hero-1", "creature-3"]);
    expect(changeGroupKeys(["hero-1"], ["creature-2"], null)).toEqual(["creature-2"]);
  });

  it("shifts every item by the same step and stops each at the map edge", () => {
    const shifted = shiftGroup([{ key: "a", position: { x: 0.5, y: 0.5 } }, { key: "b", position: { x: 0.95, y: 0.1 } }], { x: 0.1, y: -0.2 });
    expect(shifted.map((item) => item.next)).toEqual([{ x: 0.6, y: 0.3 }, { x: 1, y: 0 }]);
  });

  it("lets the GM's group step into the black field but not past it", () => {
    const shifted = shiftGroup([{ key: "a", position: { x: 0.95, y: 0.1 } }, { key: "b", position: { x: 1.45, y: 0.5 } }], { x: 0.1, y: -0.2 }, OFF_MAP_REACH);
    expect(shifted.map((item) => item.next)).toEqual([{ x: 1.05, y: -0.1 }, { x: 1.5, y: 0.3 }]);
  });
});

describe("group turn", () => {
  it("turns a point around the pivot in map proportions, so a quarter turn on a wide map goes twice as far down", () => {
    const turned = turnAroundPivot({ x: 0.6, y: 0.5 }, { x: 0.5, y: 0.5 }, { degrees: 90, factor: 1 }, 2);
    expect(turned.x).toBeCloseTo(0.5);
    expect(turned.y).toBeCloseTo(0.7);
  });

  it("grows the distance from the pivot and returns home after four quarter turns", () => {
    expect(turnAroundPivot({ x: 0.6, y: 0.5 }, { x: 0.5, y: 0.5 }, { degrees: 0, factor: 2 }, 1.5)).toEqual({ x: 0.7, y: 0.5 });
    let point = { x: 0.3, y: 0.8 };
    for (let step = 0; step < 4; step += 1) point = turnAroundPivot(point, { x: 0.5, y: 0.5 }, { degrees: 90, factor: 1 }, 1.5);
    expect(point.x).toBeCloseTo(0.3);
    expect(point.y).toBeCloseTo(0.8);
  });

  it("wraps rotation into 0..359 both ways", () => {
    expect(addRotation(350, 20)).toBe(10);
    expect(addRotation(10, -20)).toBe(350);
    expect(addRotation(0, 360)).toBe(0);
  });

  it("takes the mean of the members as the pivot", () => {
    expect(findPointsMean([{ x: 0, y: 0 }, { x: 1, y: 0.5 }, { x: 0.5, y: 1 }])).toEqual({ x: 0.5, y: 0.5 });
  });

  it("centres the group frame on that pivot, wide enough for the farthest member", () => {
    const frame = findGroupFrame([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0.9, y: 0.3 }]);
    expect(frame.x).toBeCloseTo(-0.3);
    expect(frame.y).toBeCloseTo(-0.1);
    expect(frame.width).toBeCloseTo(1.2);
    expect(frame.height).toBeCloseTo(0.4);
  });
});

describe("parseGroupMoves", () => {
  it("accepts unique ids with positions and removal only when allowed", () => {
    expect(parseGroupMoves([{ id: 1, at: { x: 0.1, y: 0.2 } }, { id: 2, at: null }], true)).toEqual([{ id: 1, at: { x: 0.1, y: 0.2 } }, { id: 2, at: null }]);
    expect(parseGroupMoves([{ id: 2, at: null }], false)).toBeNull();
  });

  it("rejects bad ids, duplicates, bad positions and oversized batches", () => {
    expect(parseGroupMoves([{ id: 0, at: { x: 0, y: 0 } }], true)).toBeNull();
    expect(parseGroupMoves([{ id: 1, at: { x: 0, y: 0 } }, { id: 1, at: { x: 1, y: 1 } }], true)).toBeNull();
    expect(parseGroupMoves([{ id: 1, at: { x: "a", y: 0 } }], true)).toBeNull();
    expect(parseGroupMoves([null], true)).toBeNull();
    expect(parseGroupMoves("nope", true)).toBeNull();
    expect(parseGroupMoves(Array.from({ length: GROUP_MOVE_LIMIT + 1 }, (_, index) => ({ id: index + 1, at: { x: 0, y: 0 } })), true)).toBeNull();
  });

  it("parses token moves where heroes may leave the map but creatures may not", () => {
    expect(parseMapTokenMoves({ heroes: [{ id: 1, at: null }], creatures: [{ id: 5, at: { x: 0.5, y: 0.5 } }] })).toEqual({ heroes: [{ id: 1, at: null }], creatures: [{ id: 5, at: { x: 0.5, y: 0.5 } }] });
    expect(parseMapTokenMoves({ heroes: [], creatures: [{ id: 5, at: null }] })).toBeNull();
    expect(parseMapTokenMoves(null)).toBeNull();
  });

  it("lets the GM move heroes and creatures into the black field around the map", () => {
    expect(parseMapTokenMoves({ heroes: [{ id: 1, at: { x: -0.3, y: 0.5 } }], creatures: [{ id: 5, at: { x: 1.4, y: 1.7 } }] })).toEqual({ heroes: [{ id: 1, at: { x: -0.3, y: 0.5 } }], creatures: [{ id: 5, at: { x: 1.4, y: 1.5 } }] });
  });
});

describe("parsePositionMoves", () => {
  it("accepts placed moves and rejects removal", () => {
    expect(parsePositionMoves([{ id: 3, at: { x: 0.4, y: 0.6 } }])).toEqual([{ id: 3, at: { x: 0.4, y: 0.6 } }]);
    expect(parsePositionMoves([{ id: 3, at: null }])).toBeNull();
  });

  it("keeps moves on the map unless the black field is allowed", () => {
    expect(parsePositionMoves([{ id: 3, at: { x: 1.2, y: -0.3 } }])).toEqual([{ id: 3, at: { x: 1, y: 0 } }]);
    expect(parsePositionMoves([{ id: 3, at: { x: 1.2, y: -0.3 } }], OFF_MAP_REACH)).toEqual([{ id: 3, at: { x: 1.2, y: -0.3 } }]);
    expect(parsePositionMoves([{ id: 3, at: { x: 1.7, y: -0.3 } }], OFF_MAP_REACH)).toEqual([{ id: 3, at: { x: 1.5, y: -0.3 } }]);
  });
});

describe("findIdInGroupKey", () => {
  it("бере число після останнього дефіса ключа групи", () => {
    expect(findIdInGroupKey("object-42")).toBe(42);
    expect(findIdInGroupKey("creature-7")).toBe(7);
  });
});

describe("сталі групи", () => {
  it("збирає ключі вибору за спільним ключем групи й пропускає самотні рядки", () => {
    const groups = collectMapGroups({
      objects: [{ id: 1, groupKey: "a" }, { id: 2, groupKey: null }, { id: 3, groupKey: "lonely" }],
      drawings: [{ id: 5, groupKey: "a" }],
      creatures: [{ id: 7, groupKey: "b" }, { id: 8, groupKey: "b" }],
    });
    expect(groups).toEqual([["object-1", "drawing-5"], ["creature-7", "creature-8"]]);
  });

  it("групує обʼєкти, намальоване й істот, але не героїв і не сміття", () => {
    expect(parseGroupedKeys(["object-1", "drawing-2", "creature-3", "object-4"])).toEqual({ objects: [1, 4], drawings: [2], creatures: [3] });
    expect(parseGroupedKeys(["hero-1", "object-2"])).toBeNull();
    expect(parseGroupedKeys(["object-0"])).toBeNull();
    expect(parseGroupedKeys(["object-1", "object-1"])).toBeNull();
    expect(parseGroupedKeys([])).toBeNull();
    expect(parseGroupedKeys("object-1")).toBeNull();
    expect(parseGroupedKeys([1])).toBeNull();
    expect(parseGroupedKeys(Array.from({ length: GROUP_MOVE_LIMIT + 1 }, (_, index) => `object-${index + 1}`))).toBeNull();
  });

  it("нова група забирає учасників зі старих, а розгрупування їх звільняє", () => {
    const groups = [["object-1", "object-2", "object-3"], ["drawing-4", "object-5"]];
    expect(changeMapGroups(groups, ["object-3", "drawing-4"], true)).toEqual([["object-1", "object-2"], ["object-3", "drawing-4"]]);
    expect(changeMapGroups(groups, ["object-1", "object-2", "object-3"], false)).toEqual([["drawing-4", "object-5"]]);
    expect(changeMapGroups(groups, ["object-5"], true)).toEqual([["object-1", "object-2", "object-3"]]);
  });
});

describe("findPartySpots", () => {
  it("без сітки ставить партію колом навколо точки, не купою й не за краєм", () => {
    const spots = findPartySpots({ x: 0.5, y: 0.5 }, 5, [], null, 2);
    expect(spots[0]).toEqual({ x: 0.5, y: 0.5 });
    expect(new Set(spots.map((spot) => `${spot.x.toFixed(3)}:${spot.y.toFixed(3)}`)).size).toBe(5);
    expect(findPartySpots({ x: 0, y: 0 }, 5, [], null, 2).every((spot) => spot.x >= 0 && spot.y >= 0)).toBe(true);
  });
  it("на сітці обходить зайняті клітинки", () => {
    const frame = { aspect: 1, grid: { columns: 10, offsetX: 0, offsetY: 0, isVisible: true } };
    const [spot] = findPartySpots({ x: 0.55, y: 0.55 }, 1, [{ x: 0.55, y: 0.55 }], frame, 1);
    expect(spot).not.toEqual({ x: 0.55, y: 0.55 });
  });
});
