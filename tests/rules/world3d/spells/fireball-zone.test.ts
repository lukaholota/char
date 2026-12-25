import { describe, expect, it } from "vitest";
import { ReachMap } from "@/components/games/world3d/spell-field";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findDirection, isBodyInVolume, isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const FIREBALL: SpellVolume = { shape: "sphere", origin: feet(0, 15, 0), sizeFeet: 20 };
const HERO = { radius: 400, height: 1800 };
const slab = (holes: { x: number; z: number; w: number; d: number }[]): WorldNode => ({ id: "slab", kind: "slab", at: feet(0, 10, 0), yaw: 0, size: [20_000, 300, 20_000], material: "planks", holes });
const corner = (): WorldNode => ({ id: "corner", kind: "wall", at: [2000, 0, -3000], yaw: 90, size: [6000, 9000, 300], material: "fieldstone", openings: [] });

const isBodyReached = (space: WorldSpace, at: Vec3Mm) => isBodyInVolume(FIREBALL, { at, body: HERO }, space);
/// Чи намалює вогонь цю точку: лежить у зоні й ближче, ніж перша перешкода на карті показу.
function isPointDrawn(space: WorldSpace, volume: SpellVolume, point: Vec3Mm) {
  const map = new ReachMap();
  map.measure(space, volume);
  const offset = point.map((value, axis) => (value - volume.origin[axis]) / 1000) as Vec3Mm;
  return isPointInVolume(volume, point) && map.read(offset) > Math.hypot(...offset) - 0.05;
}

describe("«Вогняна куля» і перешкоди", () => {
  const belowOpening = feet(0, 2, 0);

  it.each([
    { name: "під отвором", space: buildWorldSpace([slab([{ x: 0, z: 0, w: 2000, d: 2000 }])]), isReached: true },
    { name: "під суцільною плитою", space: buildWorldSpace([slab([])]), isReached: false },
  ])("$name: правило й показ кажуть одне", ({ space, isReached }) => {
    expect(isBodyReached(space, feet(0, 0, 0))).toBe(isReached);
    expect(isPointDrawn(space, FIREBALL, belowOpening)).toBe(isReached);
  });

  it("за рогом стіна закриває, а поруч із нею — ні", () => {
    const space = buildWorldSpace([corner()]);
    const [behind, beside]: Vec3Mm[] = [[3500, 4000, -2000], [3500, 4000, 2500]];
    expect([isBodyReached(space, behind), isBodyReached(space, beside)]).toEqual([false, true]);
    expect([isPointDrawn(space, FIREBALL, behind), isPointDrawn(space, FIREBALL, beside)]).toEqual([false, true]);
  });

  it.each([{ shape: "cone", sizeFeet: 60 }, { shape: "line", sizeFeet: 100 }] as const)("$shape: коротші промені не губить стіну на шляху", ({ shape, sizeFeet }) => {
    const volume: SpellVolume = { shape, sizeFeet, origin: [0, 1500, -2000], yaw: 90, pitch: 10 };
    const [before, after] = [1.2, 5].map((meters) => findDirection(90, 10).map((part, axis) => volume.origin[axis] + part * meters * 1000) as Vec3Mm);
    const space = buildWorldSpace([corner()]);
    expect([isPointDrawn(space, volume, before), isPointDrawn(space, volume, after)]).toEqual([true, false]);
    expect(isPointDrawn(buildWorldSpace([]), volume, after)).toBe(true);
  });
});
