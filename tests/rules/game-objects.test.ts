import { describe, expect, it } from "vitest";
import { findDefaultObjectHeight } from "@/lib/refs/object-heights";
import { buildLibraryObjectKey, OBJECT_LIBRARY_CATEGORIES } from "@/lib/refs/object-library";
import { OBJECT_LIBRARY } from "@/lib/refs/object-library-catalog";
import { applyObjectTransform, buildSceneObjectViews, clampObjectAspect, findBackSortOrder, findObjectHeight, findFrontSortOrder, findObjectWidthShare, OBJECT_APPEARANCE_LIMITS, OBJECT_LIMITS, parseObjectAppearance, parseObjectChanges, parseObjectPlacement, placeObjectCopy, scatterObjectPlacement, stretchObject, toObjectPlacement, toObjectTransform, turnObjectWithGroup, type ObjectPlacement } from "@/rules/game-objects";

const placement = { at: { x: 0.5, y: 0.25 }, widthCells: 2, rotation: 90, name: "Скриня", isHidden: false, sortOrder: 0 };
const row = (id: number, overrides: Partial<{ isHidden: boolean; sortOrder: number; x: number }> = {}) => ({ id, imageKey: `token-images/1/${id}`, name: null, x: 0.1, y: 0.2, widthCells: 1, heightScale: 1, rotation: 0, isHidden: false, sortOrder: 0, floor: null, aspect: 1, ...overrides });

describe("parseObjectPlacement", () => {
  it("keeps a valid placement with a trimmed name and rounded shares", () => {
    expect(parseObjectPlacement({ ...placement, at: { x: 0.123456, y: 1 }, name: "  Скриня  ", widthCells: 1.234 })).toEqual({ ...placement, at: { x: 0.1235, y: 1 }, widthCells: 1.23, heightScale: 1, floor: null, aspect: 1 });
  });

  it("keeps a stretch and a point in the black field beside the map, up to half the map away", () => {
    expect(parseObjectPlacement({ ...placement, at: { x: 1.2, y: -0.4 }, heightScale: 0.333 })).toMatchObject({ at: { x: 1.2, y: -0.4 }, heightScale: 0.33 });
  });

  it("turns an empty name into none", () => {
    expect(parseObjectPlacement({ ...placement, name: "   " })?.name).toBeNull();
    expect(parseObjectPlacement({ ...placement, name: null })?.name).toBeNull();
  });

  it.each([
    ["null", null],
    ["a point beyond the black field", { ...placement, at: { x: 1.6, y: 0.5 } }],
    ["a stretch above the limit", { ...placement, heightScale: OBJECT_LIMITS.heightScale.max + 1 }],
    ["a stretch as text", { ...placement, heightScale: "2" }],
    ["no point", { ...placement, at: null }],
    ["a size below a quarter cell", { ...placement, widthCells: 0.1 }],
    ["a size above the limit", { ...placement, widthCells: OBJECT_LIMITS.widthCells.max + 1 }],
    ["a fractional rotation", { ...placement, rotation: 12.5 }],
    ["a full turn", { ...placement, rotation: 360 }],
    ["a fractional order", { ...placement, sortOrder: 0.5 }],
    ["a huge order", { ...placement, sortOrder: 10_000_000 }],
    ["a name that is too long", { ...placement, name: "я".repeat(41) }],
    ["a name that is not text", { ...placement, name: 5 }],
    ["hidden as text", { ...placement, isHidden: "yes" }],
  ])("rejects %s", (_name, raw) => {
    expect(parseObjectPlacement(raw)).toBeNull();
  });
});

describe("buildSceneObjectViews", () => {
  it("never gives hidden objects to players", () => {
    const rows = [row(1), row(2, { isHidden: true })];
    expect(buildSceneObjectViews(rows, false, () => 3).map((object) => object.id)).toEqual([1]);
    expect(buildSceneObjectViews(rows, true, () => 3).map((object) => object.id)).toEqual([1, 2]);
  });

  it("gives players neither hidden objects nor the GM's objects in the black field", () => {
    const rows = [row(1), row(2, { x: 1.2 }), row(3, { x: -0.01 })];
    expect(buildSceneObjectViews(rows, false, () => 3).map((object) => object.id)).toEqual([1]);
    expect(buildSceneObjectViews(rows, true, () => 3).map((object) => object.id)).toEqual([1, 2, 3]);
  });

  it("orders by layer, then by creation", () => {
    const rows = [row(3, { sortOrder: 1 }), row(2), row(1), row(4, { sortOrder: -1 })];
    expect(buildSceneObjectViews(rows, true, () => 3).map((object) => object.id)).toEqual([4, 1, 2, 3]);
  });

  it("builds an image address and a point from the row", () => {
    const [object] = buildSceneObjectViews([row(1)], true, () => 3);
    expect(object.at).toEqual({ x: 0.1, y: 0.2 });
    expect(object.imageUrl).toContain("token-images/1/1");
  });
});

describe("object height", () => {
  it("is the picture's own until the GM sets one, and zero means flat", () => {
    const [object] = buildSceneObjectViews([row(1)], true, () => 3);
    expect(findObjectHeight(object)).toBe(3);
    expect(findObjectHeight({ ...object, heightFeet: 0 })).toBe(0);
    expect(toObjectPlacement({ ...object, heightFeet: 12 })).toMatchObject({ heightFeet: 12 });
  });

  it("accepts whole feet from 0 to 300", () => {
    expect(parseObjectPlacement({ ...placement, heightFeet: 300 })).toMatchObject({ heightFeet: 300 });
    expect([-1, 301, 2.5, "7"].map((heightFeet) => parseObjectPlacement({ ...placement, heightFeet }))).toEqual([null, null, null, null]);
  });

  it("comes from the library category; floor plans are flat and own images stand tall", () => {
    expect(findDefaultObjectHeight("games/7/floors/plan")).toBe(0);
    expect(findDefaultObjectHeight("token-images/1/abc")).toBe(5);
    const heights = new Map(OBJECT_LIBRARY.map(({ slug, category }) => [category, findDefaultObjectHeight(buildLibraryObjectKey(slug))]));
    expect(OBJECT_LIBRARY_CATEGORIES.filter(({ id, heightFeet }) => heights.has(id) && heights.get(id) !== heightFeet)).toEqual([]);
  });
});

describe("object size and layers", () => {
  it("measures width in grid cells, or in twentieths of the map without a grid", () => {
    expect(findObjectWidthShare(2, 40)).toBe(0.05);
    expect(findObjectWidthShare(2, null)).toBe(0.1);
  });

  it("round-trips through the token handles and keeps the size in bounds", () => {
    expect(toObjectTransform({ rotation: 45, widthCells: 1.5 })).toEqual({ rotation: 45, scale: 150 });
    expect(applyObjectTransform(placement, { rotation: 10, scale: 10 })).toMatchObject({ rotation: 10, widthCells: OBJECT_LIMITS.widthCells.min });
    expect(applyObjectTransform(placement, { rotation: 0, scale: 300 }).widthCells).toBe(3);
  });

  it("puts a raised object above all and a lowered one below all", () => {
    expect(findFrontSortOrder([{ sortOrder: -2 }, { sortOrder: 4 }])).toBe(5);
    expect(findBackSortOrder([{ sortOrder: -2 }, { sortOrder: 4 }])).toBe(-3);
    expect(findFrontSortOrder([])).toBe(0);
    expect(findBackSortOrder([])).toBe(0);
  });

  it("drops view-only fields from a placement", () => {
    expect(toObjectPlacement({ ...placement, id: 1, imageKey: "k", imageUrl: "u" } as never)).toEqual(placement);
  });
});

describe("placeObjectCopy", () => {
  const placement: ObjectPlacement = { at: { x: 0.2, y: 0.2 }, widthCells: 2, rotation: 15, name: null, isHidden: false, sortOrder: 0, floor: null, aspect: 1 };
  it("без розкиду лишає розмір і поворот, міняє лише місце", () => {
    expect(placeObjectCopy(placement, { x: 0.6, y: 0.4 }, { isOn: false, sizeSpread: 0.3 })).toEqual({ ...placement, at: { x: 0.6, y: 0.4 } });
  });
  it("режим розкиду або Shift міняють розмір у межах", () => {
    for (const [scatter, isForced] of [[{ isOn: true, sizeSpread: 0.1 }, false], [{ isOn: false, sizeSpread: 0.1 }, true]] as const) {
      const copy = placeObjectCopy(placement, { x: 0.6, y: 0.4 }, scatter, isForced);
      expect(copy.at).toEqual({ x: 0.6, y: 0.4 });
      expect(copy.widthCells).toBeGreaterThanOrEqual(1.8);
      expect(copy.widthCells).toBeLessThanOrEqual(2.2);
    }
  });
});

describe("scatterObjectPlacement", () => {
  const full = { ...placement, floor: null, aspect: 1 };
  it("міняє розмір у межах заданого розкиду в обидва боки й повертає випадково, решту лишає", () => {
    expect(scatterObjectPlacement(full, 0.3, () => 0)).toEqual({ ...full, widthCells: 1.4, rotation: 0 });
    expect(scatterObjectPlacement(full, 0.3, () => 0.999)).toEqual({ ...full, widthCells: 2.6, rotation: 359 });
    expect(scatterObjectPlacement(full, 0.1, () => 0).widthCells).toBe(1.8);
    expect(scatterObjectPlacement(full, 0.1, () => 0.5).widthCells).toBe(2);
  });
  it("не виходить за межі ширини", () => {
    expect(scatterObjectPlacement({ ...full, widthCells: OBJECT_LIMITS.widthCells.max }, 0.3, () => 0.999).widthCells).toBe(OBJECT_LIMITS.widthCells.max);
    expect(scatterObjectPlacement({ ...full, widthCells: OBJECT_LIMITS.widthCells.min }, 0.3, () => 0).widthCells).toBe(OBJECT_LIMITS.widthCells.min);
  });
});

describe("clampObjectAspect", () => {
  it("keeps a wide cart wide and rounds it", () => {
    expect(clampObjectAspect(1280, 600)).toBe(2.133);
  });

  it("falls back to a square for an unreadable image and clamps extreme strips", () => {
    expect(clampObjectAspect(0, 0)).toBe(1);
    expect(clampObjectAspect(100, 0)).toBe(1);
    expect(clampObjectAspect(10_000, 10)).toBe(OBJECT_LIMITS.aspect.max);
    expect(clampObjectAspect(1, 10_000)).toBe(OBJECT_LIMITS.aspect.min);
  });
});

describe("parseObjectChanges", () => {
  const full = { ...placement, floor: null, aspect: 1 };
  it("keeps a batch of valid changes", () => {
    expect(parseObjectChanges([{ id: 1, placement: full }, { id: 2, placement: { ...full, at: { x: 1.3, y: 0.5 } } }])?.map((change) => change.placement.at)).toEqual([full.at, { x: 1.3, y: 0.5 }]);
  });

  it.each([
    ["an empty batch", []],
    ["not a list", { id: 1, placement: full }],
    ["a repeated object", [{ id: 1, placement: full }, { id: 1, placement: full }]],
    ["a wrong id", [{ id: 0, placement: full }]],
    ["a broken placement", [{ id: 1, placement: { ...full, widthCells: 0 } }]],
    ["more than a scene holds", Array.from({ length: OBJECT_LIMITS.perScene + 1 }, (_, index) => ({ id: index + 1, placement: full }))],
  ])("rejects %s", (_name, raw) => {
    expect(parseObjectChanges(raw)).toBeNull();
  });
});

describe("stretchObject", () => {
  const rug: ObjectPlacement = { at: { x: 0.5, y: 0.5 }, widthCells: 2, heightScale: 1, rotation: 0, name: null, isHidden: false, sortOrder: 0, floor: null, aspect: 1 };
  const findHeight = (object: ObjectPlacement) => object.widthCells * object.heightScale;

  it("makes a rug longer without making it wider", () => {
    expect(stretchObject(rug, "height", 3)).toEqual({ ...rug, heightScale: 3 });
  });

  it("makes a rug wider and keeps its height", () => {
    const wide = stretchObject(rug, "width", 2);
    expect(wide.widthCells).toBe(4);
    expect(findHeight(wide)).toBeCloseTo(findHeight(rug), 5);
  });

  it("stays inside the size limits", () => {
    expect(stretchObject(rug, "height", 1000).heightScale).toBe(OBJECT_LIMITS.heightScale.max);
    expect(stretchObject({ ...rug, widthCells: OBJECT_LIMITS.widthCells.max }, "width", 2).widthCells).toBe(OBJECT_LIMITS.widthCells.max);
  });
});

describe("turnObjectWithGroup", () => {
  const horse: ObjectPlacement = { at: { x: 0.6, y: 0.5 }, widthCells: 1, heightScale: 1, rotation: 350, name: null, isHidden: false, sortOrder: 0, floor: null, aspect: 1 };
  const pivot = { x: 0.5, y: 0.5 };

  it("swings around the group middle and turns by the same angle", () => {
    const turned = turnObjectWithGroup(horse, pivot, { degrees: 90, factor: 1 }, 1);
    expect(turned.at.x).toBeCloseTo(0.5, 5);
    expect(turned.at.y).toBeCloseTo(0.6, 5);
    expect(turned.rotation).toBe(80);
  });

  it("grows with the group away from its middle", () => {
    const grown = turnObjectWithGroup(horse, pivot, { degrees: 0, factor: 2 }, 1);
    expect(grown.at.x).toBeCloseTo(0.7, 5);
    expect(grown.widthCells).toBe(2);
  });

  it("stops at the edge of the black field", () => {
    expect(turnObjectWithGroup({ ...horse, at: { x: 1.4, y: 0.5 } }, pivot, { degrees: 0, factor: 3 }, 1).at.x).toBe(1.5);
  });
});

describe("parseObjectAppearance", () => {
  const look = { brightness: 100, contrast: 100, hue: 0, opacity: 100 };

  it("keeps a valid look, drops unknown fields and treats nothing as no look", () => {
    expect(parseObjectAppearance({ ...look, hue: -180, url: "x" })).toEqual({ ...look, hue: -180 });
    expect(parseObjectAppearance(null)).toBeUndefined();
    expect(parseObjectAppearance(undefined)).toBeUndefined();
  });

  it.each(["brightness", "contrast", "hue", "opacity"] as const)("rejects %s outside its limits or of a wrong type", (field) => {
    const { min, max } = OBJECT_APPEARANCE_LIMITS[field];
    for (const value of [min - 1, max + 1, "50", null, NaN]) expect(parseObjectAppearance({ ...look, [field]: value })).toBeNull();
  });

  it("rejects text", () => expect(parseObjectAppearance("100")).toBeNull());
});
