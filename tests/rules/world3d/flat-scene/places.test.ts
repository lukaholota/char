import { describe, expect, it } from "vitest";
import { findGridWidth, findMapSize, placePoint } from "@/rules/world3d/flat-scene/map-size";
import { buildFlatSettings, guessPlace, isMapHidden } from "@/rules/world3d/flat-scene/places";
import { buildDrawnWall, buildInn, buildLine, buildScene } from "./helpers";

const grid = (columns: number, distance?: number, unit: "ft" | "m" | "km" | "mi" = "ft") => ({ columns, offsetX: 0, offsetY: 0, isVisible: true, opacity: 1, ...(distance && { scale: { distance, unit } }) });
const HALL = [buildDrawnWall([0.2, 0.2], [0.8, 0.2], [0.8, 0.8])];

describe("розмір мапи", () => {
  it("клітинка без підпису — пʼять футів, з підписом — її відстань", () => {
    expect(findGridWidth(grid(20))).toBe(30_480);
    expect(findGridWidth(grid(20, 2, "m"))).toBe(40_000);
  });
  it("географічна сітка й порожня сцена чекають на майстра", () => {
    expect(findGridWidth(grid(20, 5, "km"))).toBeNull();
    expect(findGridWidth(grid(20, 1, "mi"))).toBeNull();
    expect(findGridWidth(null)).toBeNull();
    expect(findMapSize(grid(20, 5, "km"), 100, 2)).toEqual({ width: 30_480, depth: 15_240 });
  });
  it.each([[100, 0.05], [100, 11], [100, Number.NaN], [5, 2], [1500, 0.5], [100, 10]])("ширина %d футів і пропорція %d: лише те, що влазить у світ", (feet, aspect) => {
    expect(findMapSize(null, feet, aspect)).toEqual(feet === 100 && aspect === 10 ? { width: 30_480, depth: 3048 } : null);
  });
  it("середина картинки — нуль, верх — менша z", () => {
    const size = { width: 30_480, depth: 15_240 };
    expect(placePoint({ x: 0.5, y: 0.5 }, size)).toEqual([0, 0]);
    expect(placePoint({ x: 0, y: 0 }, size)).toEqual([-15_240, -7620]);
  });
});

describe("здогад про місце", () => {
  it("без стін — надворі", () => expect(guessPlace(buildScene())).toBe("outdoors"));
  it("ламана обводка — печера", () => expect(guessPlace(buildScene({ walls: [buildDrawnWall([0.1, 0.1], [0.3, 0.4], [0.4, 0.2], [0.7, 0.6])] }))).toBe("cave"));
  it("вікна — будівля навіть уночі", () => expect(guessPlace(buildInn({ lighting: "dark" }))).toBe("building"));
  it.each(["dark", "dim"] as const)("рівні стіни й %s — підземелля", (lighting) => expect(guessPlace(buildScene({ walls: HALL, lighting }))).toBe("dungeon"));
  it("таємні двері — підземелля", () => expect(guessPlace(buildScene({ walls: [...HALL, buildLine("door", [0.2, 0.2], [0.2, 0.3], { lock: "secret" })] }))).toBe("dungeon"));
  it("рівні стіни вдень — будівля", () => expect(guessPlace(buildScene({ walls: HALL }))).toBe("building"));
  it("стіна нульової довжини не ламає здогад", () => expect(guessPlace(buildScene({ walls: [buildDrawnWall([0.2, 0.2], [0.2, 0.2])] }))).toBe("building"));
});

describe("налаштування нового світу", () => {
  it("підземелля не має ні неба, ні погоди", () => {
    expect(buildFlatSettings(buildScene({ weather: "rain", lighting: "dark" }), { place: "dungeon", ground: "cobble" })).toMatchObject({ isUnderground: true, weather: "clear", windPercent: 0, sight: "heroes", ground: "cobble" });
  });
  it.each(["off", "bright"] as const)("%s: мапа без темряви лишає печеру й підземелля під небом", (lighting) => {
    for (const place of ["cave", "dungeon"] as const) expect(buildFlatSettings(buildScene({ lighting }), { place, ground: "rock" })).toMatchObject({ isUnderground: false, hour: 14 });
  });
  it("надворі година й погода беруться зі сцени", () => {
    expect(buildFlatSettings(buildScene({ weather: "storm", lighting: "dark" }), { place: "outdoors", ground: "grass" })).toMatchObject({ hour: 23, weather: "rain", isUnderground: false });
    expect(buildFlatSettings(buildScene({ weather: "embers" }), { place: "outdoors", ground: "grass" })).toMatchObject({ hour: 14, weather: "clear" });
  });
  it("сцена без туману й темряви видна всім, із туманом — лише очима героїв", () => {
    const choice = { place: "building", ground: "earth" } as const;
    expect(buildFlatSettings(buildScene(), choice)).not.toHaveProperty("sight");
    expect(buildFlatSettings(buildScene({ hasFog: true }), choice).sight).toBe("heroes");
  });
  it.each([[{}, false], [{ hasFog: true }, true], [{ lighting: "dark" }, true], [{ lighting: "bright" }, true]] as const)("%j: щось сховано від гравців — %s", (patch, isHidden) => {
    expect(isMapHidden(buildScene(patch))).toBe(isHidden);
  });
});
