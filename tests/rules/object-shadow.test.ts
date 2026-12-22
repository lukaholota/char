import { describe, expect, it } from "vitest";
import type { MapFrame } from "@/rules/game-grid";
import { buildLitAreas, DEFAULT_LIGHT_LOOK, isDaylight, SUN_SIDES, type LightSource, type SceneLighting, type SunKind } from "@/rules/game-lighting";
import { collectSightSegments } from "@/rules/game-walls";
import { buildBuildingShadows, buildOpenAirPath, findObjectShadow, findShadowDirection, findSunShadowDirection, type ShadowScene } from "@/rules/object-shadow";
import { findClosedOutlines } from "@/rules/wall-outlines";

const at = (x: number, y: number) => ({ x, y });
/// 20 клітинок по 5 фт на квадратній мапі: фут — одна одиниця, обʼєкт на клітинку — 5 одиниць.
const frame: MapFrame = { aspect: 1, grid: { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.4 } };
const torchAt = (x: number, y: number): LightSource => ({ at: at(x, y), brightFeet: 20, dimFeet: 20, look: DEFAULT_LIGHT_LOOK });
const sunAt = (x: number, y: number, sun: SunKind): LightSource => ({ ...torchAt(x, y), sun });
type SceneOptions = { lights?: LightSource[]; walls?: Array<Array<{ x: number; y: number }>>; openings?: Array<Array<{ x: number; y: number }>>; lighting?: SceneLighting; frame?: MapFrame | null };
function buildScene({ lights = [], walls = [], openings = [], lighting = "bright", frame: sceneFrame = frame }: SceneOptions): ShadowScene {
  const segments = collectSightSegments(walls, 1);
  const outlines = findClosedOutlines(collectSightSegments([...walls, ...openings], 1));
  return { lighting, frame: sceneFrame, aspect: 1, lights: buildLitAreas({ lights: lights.map((light) => ({ ...light, isDaylight: isDaylight(light) })), segments, outlines, frame: sceneFrame, aspect: 1 }) };
}
const shadowAt = (x: number, y: number, options: SceneOptions, heightFeet = 5) => findObjectShadow({ at: at(x, y), widthShare: 0.05, heightFeet }, buildScene(options));
const findLength = (shadow: { x: number; y: number } | null) => Math.hypot(shadow!.x, shadow!.y);

/// Дім посеред мапи з проймою в лівій стіні.
const house = { walls: [[at(0.4, 0.45), at(0.4, 0.4), at(0.6, 0.4), at(0.6, 0.6), at(0.4, 0.6), at(0.4, 0.55)]], openings: [[at(0.4, 0.45), at(0.4, 0.55)]] };
const shutHouse = { walls: [...house.walls, ...house.openings] };

describe("findObjectShadow", () => {
  it("every tall object casts a shadow by default, a flat one never does, and there is none in the dark", () => {
    expect(shadowAt(0.5, 0.5, {})!.opacity).toBeGreaterThan(0);
    expect(shadowAt(0.5, 0.5, { lighting: "off", frame: null })!.opacity).toBeGreaterThan(0);
    expect(shadowAt(0.5, 0.5, {}, 0)).toBeNull();
    expect(shadowAt(0.5, 0.5, { lights: [sunAt(-0.1, 0.5, "low")] }, 0)).toBeNull();
    expect(shadowAt(0.5, 0.5, { lighting: "dark" })).toBeNull();
  });

  it("grows with height up to a limit", () => {
    const lights = [sunAt(-0.1, 0.5, "low")];
    expect(findLength(shadowAt(0.5, 0.5, { lights }, 6))).toBeCloseTo(2 * findLength(shadowAt(0.5, 0.5, { lights }, 3)));
    expect(findLength(shadowAt(0.5, 0.5, { lights }, 300))).toBeCloseTo(3);
  });

  it("falls away from the light: dense where it is bright, faint where it is dim", () => {
    const bright = shadowAt(0.4, 0.5, { lights: [torchAt(0.3, 0.5)] })!;
    const dim = shadowAt(0.6, 0.5, { lights: [torchAt(0.3, 0.5)] })!;
    expect(bright.x).toBeGreaterThan(0);
    expect(bright.y).toBeCloseTo(0);
    expect(bright.opacity).toBeGreaterThan(2 * dim.opacity);
    expect(findLength(dim)).toBeGreaterThan(findLength(bright));
  });

  it("picks the brighter light, then the nearer one, and only what walls let through", () => {
    const pair = [torchAt(0.3, 0.5), torchAt(0.7, 0.5)];
    expect(shadowAt(0.6, 0.5, { lights: pair })!.x).toBeLessThan(0);
    expect(shadowAt(0.6, 0.5, { lights: pair, walls: [[at(0.65, 0), at(0.65, 1)]] })!.x).toBeGreaterThan(0);
    const nearbyCandle = { ...torchAt(0.6, 0.5), brightFeet: 0, dimFeet: 30 };
    expect(shadowAt(0.5, 0.5, { lights: [torchAt(0.35, 0.5), nearbyCandle] })!.x).toBeGreaterThan(0);
  });

  it("a fire standing on the object does not shade it", () => {
    expect(shadowAt(0.5, 0.5, { lighting: "dark", lights: [torchAt(0.5, 0.5)] })).toBeNull();
  });

  it("a zenith sun gives short dense shadows, a low one long and faint; both beat a torch", () => {
    const zenith = shadowAt(0.5, 0.5, { lights: [torchAt(0.6, 0.5), sunAt(-0.1, 0.5, "zenith")] })!;
    const low = shadowAt(0.5, 0.5, { lights: [torchAt(0.6, 0.5), sunAt(-0.1, 0.5, "low")] })!;
    expect(findLength(low)).toBeGreaterThan(4 * findLength(zenith));
    expect(zenith.opacity).toBeGreaterThan(low.opacity);
    expect([zenith.x > 0, low.x > 0]).toEqual([true, true]);
  });

  it("a sun beyond the map throws every shadow the same way, also on a stretched map", () => {
    const corners = [shadowAt(0.05, 0.05, { lights: [sunAt(-0.25, 0.5, "low")] })!, shadowAt(0.05, 0.95, { lights: [sunAt(-0.25, 0.5, "low")] })!];
    for (const shadow of corners) expect([shadow.x > 0, Math.abs(shadow.y) < 1e-6]).toEqual([true, true]);
    expect(shadowAt(0.05, 0.5, { lights: [sunAt(0.2, 0.5, "low")] })!.x).toBeLessThan(0);
    const directions = SUN_SIDES.map(({ at: side }) => findSunShadowDirection(side));
    expect(new Set(directions.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`.replaceAll("-0.00", "0.00"))).size).toBe(8);
    const wide = buildScene({ lights: [sunAt(-0.25, -0.25, "low")] });
    const stretched = findObjectShadow({ at: at(0.5, 0.5), widthShare: 0.05, heightFeet: 5 }, { ...wide, aspect: 4, lights: wide.lights.map((light) => ({ ...light, at: { x: light.at.x, y: light.at.y / 4 } })) })!;
    expect(stretched.x).toBeCloseTo(stretched.y);
  });

  it("daylight reaches objects in a building only through openings", () => {
    const lights = [sunAt(-0.1, 0.5, "low")];
    const dark = { lighting: "dark" as const, lights };
    expect(shadowAt(0.3, 0.5, { ...dark, ...house })!.x).toBeGreaterThan(0);
    expect(shadowAt(0.5, 0.5, { ...dark, ...house })!.x).toBeGreaterThan(0);
    expect(shadowAt(0.42, 0.42, { ...dark, ...house })).toBeNull();
    expect(shadowAt(0.5, 0.5, { ...dark, ...shutHouse })).toBeNull();
    expect(shadowAt(0.8, 0.5, { ...dark, ...shutHouse })!.x).toBeGreaterThan(0);
  });
});

describe("findShadowDirection", () => {
  it("has eight directions", () => {
    const directions = Array.from({ length: 72 }, (_, step) => findShadowDirection(at(Math.cos((step * Math.PI) / 36), Math.sin((step * Math.PI) / 36)), at(0, 0)));
    expect(new Set(directions.map(({ x, y }) => `${Math.round(x * 100) + 0},${Math.round(y * 100) + 0}`)).size).toBe(8);
    expect(Number.isFinite(findShadowDirection(at(1, 1), at(1, 1)).x)).toBe(true);
  });
});

describe("buildBuildingShadows", () => {
  it("appear only in daylight and stretch away from it", () => {
    expect(buildBuildingShadows(buildScene({ ...house, lights: [torchAt(0.2, 0.5)] }))).toEqual([]);
    const [shadow] = buildBuildingShadows(buildScene({ ...house, lights: [torchAt(-0.2, 0.5), sunAt(-0.2, 0.5, "low")] }));
    const xs = [...shadow.path.matchAll(/[ML](-?[\d.]+) /g)].map((match) => Number(match[1]));
    expect(Math.min(...xs)).toBeCloseTo(40);
    expect(Math.max(...xs)).toBeCloseTo(75);
    expect(shadow.opacity).toBeCloseTo(0.35);
  });

  it("open air is one big frame with a hole for every building", () => {
    expect(buildOpenAirPath([]).match(/M/g)).toHaveLength(1);
    expect(buildOpenAirPath([[at(1, 1), at(2, 1), at(2, 2)]])).toContain("M1 1L2 1L2 2Z");
  });
});
