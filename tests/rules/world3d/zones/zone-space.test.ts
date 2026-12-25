import { describe, expect, it } from "vitest";
import type { Ruleset } from "@/rules/types";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findFreePlace, findGroupPlaces, findPushEnd } from "@/rules/world3d/movement/place";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, type PathRequest } from "@/rules/world3d/path";
import { buildWorldSight } from "@/rules/world3d/sight/sight";
import { BLOCKS_EFFECT, BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findWall } from "@/rules/world3d/spells/wall-forms";
import { findZoneRule, listZoneSpells } from "@/rules/world3d/spells/zone-rules";
import { toFeet, toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { blockRays, buildMoveZones, isInMurk, listSightWalls, listZoneSpots, type ZoneShape } from "@/rules/world3d/zone-space";

const HERO = findActorBody("MEDIUM");
const FLOOR: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [24_000, 300, 24_000], material: "planks", holes: [] };
const space = buildWorldSpace([FLOOR]);
const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const zone = (spell: string, volume: SpellVolume, ruleset: Ruleset = "RULES_2014"): ZoneShape => ({ spell, ruleset, volume });
/// Стіна впоперек дороги: довша за підлогу, тож обійти її ніде.
const across = (spell: string, z = 5, halfFeet = 45): ZoneShape => zone(spell, { shape: "wall", origin: feet(-halfFeet, 0, z), points: [feet(-halfFeet, 0, z), feet(halfFeet, 0, z)], sizeFeet: 100, heightFeet: 10, widthFeet: 1 / 48 });
const web = zone("web", { shape: "cube", origin: feet(0, 0, 0), sizeFeet: 20, yaw: 0 });
const go = (zones: readonly ZoneShape[], request: Partial<PathRequest> = {}) => {
  const mode = request.mode ?? "walk";
  const result = findWorldPath(space, { from: feet(0, 0, 0), goal: feet(0, 0, 10), body: HERO, zones: buildMoveZones(zones, mode), ...request, mode });
  return result.ok ? Math.round(toFeet(result.path.costMm)) : result.reason;
};

describe("рух крізь зону", () => {
  it("важка місцевість подвоює ціну лише своєї ділянки", () => {
    const spikes = zone("spike-growth", { shape: "cylinder", origin: feet(0, 0, 20), sizeFeet: 10, heightFeet: 5 });
    expect(go([], { goal: feet(0, 0, 20) })).toBe(20);
    expect(go([spikes], { goal: feet(0, 0, 20) })).toBeGreaterThanOrEqual(29);
    expect(go([spikes], { goal: feet(0, 0, 20) })).toBeLessThanOrEqual(31);
    expect(go([spikes], { goal: feet(0, 0, 8) })).toBe(8);
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("драбина крізь Павутину дорожчає рівно на фути в ній: угору, вниз і власною швидкістю лазіння (%s)", (ruleset) => {
    const nodes: WorldNode[] = [FLOOR, { ...FLOOR, id: "loft", at: [0, 4000, 5000], size: [6000, 300, 6000] }, { id: "ladder", kind: "ladder", at: [0, 0, 1900], yaw: 0, size: [600, 4000, 100], material: "timber" }];
    const shaft = buildWorldSpace(nodes);
    const [bottom, top]: Vec3Mm[] = [[0, 0, 0], [0, 4000, 4000]];
    const webAt = (lowFeet: number, highFeet: number) => zone("web", { shape: "cylinder", origin: feet(0, lowFeet, 5), sizeFeet: 10, heightFeet: highFeet - lowFeet }, ruleset);
    for (const [from, goal, mode, ownSpeeds] of [[bottom, top, "walk", []], [top, bottom, "walk", []], [bottom, top, "climb", ["climb"]]] as const) {
      const climb = (zones: PathRequest["zones"], maxCostMm?: number) => findWorldPath(shaft, { from, goal, body: HERO, mode, ownSpeeds, zones, maxCostMm });
      const plain = climb([]);
      if (!plain.ok) throw new Error(plain.reason);
      const [low, high] = [plain.path.climbs![0] - 1, plain.path.climbs![0]].map((index) => plain.path.points[index]);
      const slant = Math.hypot(...high.map((value, axis) => value - low[axis])) / Math.abs(high[1] - low[1]);
      for (const [start, end] of [[2, 3], [2, 5], [4, 9], [3, 12], [6, 11]]) {
        const slowed = climb(buildMoveZones([webAt(start, end)], mode));
        const extraFeet = slowed.ok ? toFeet(slowed.path.costMm - plain.path.costMm) : slowed.reason;
        expect(Math.abs(Number(extraFeet) - (end - start) * slant), `${mode} ${start}–${end}: ${extraFeet}`).toBeLessThan(0.5);
        expect(climb(buildMoveZones([webAt(start, end)], mode), plain.path.costMm + 100)).toEqual({ ok: false, reason: "out_of_range" });
      }
      const seal = { factor: Infinity, isSolid: true, isIn: (at: Vec3Mm) => at[1] > 1500 && at[1] < 2500 };
      expect(climb([seal])).toEqual({ ok: false, reason: "blocked" });
      expect(climb(buildMoveZones([zone("web", { shape: "sphere", origin: feet(30, 5, 5), sizeFeet: 5 }, ruleset)], mode))).toEqual(plain);
    }
  });

  it("над шипами летять без сповільнення, а павутина тримає й літуна", () => {
    const grease = zone("grease", { shape: "cube", origin: feet(0, 0, -5), sizeFeet: 10, yaw: 0 });
    expect([buildMoveZones([grease], "walk").length, buildMoveZones([grease], "fly").length, buildMoveZones([grease], "jump").length]).toEqual([1, 0, 0]);
    expect(buildMoveZones([web], "fly")).toMatchObject([{ factor: 2, isSolid: false }]);
  });

  it("наземне сповільнює лише того, хто йде", () => {
    const factors = (spell: string, ruleset: Ruleset) => (["walk", "fly"] as const).map((mode) => buildMoveZones([zone(spell, { ...findSpatialProfile(ruleset, spell)!.shape!, origin: feet(0, 0, 0) }, ruleset)], mode).length);
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) for (const spell of ["sleet-storm", "grease", "spike-growth"]) expect(factors(spell, ruleset), spell).toEqual([1, 0]);
  });

  it("крізь найтоншу суцільну стіну не пройти жодним кроком, крізь вогонь — можна", () => {
    for (const goal of [8, 10, 12, 15]) expect(go([across("wall-of-force")], { goal: feet(0, 0, goal) })).toBe("blocked");
    expect(go([across("wall-of-force")], { from: feet(1, 0, 1), goal: feet(9, 0, 11) })).toBe("blocked");
    expect(go([across("wall-of-fire")])).toBe(10);
  });

  it("коротку стіну обходять, а хто стоїть у ній — виходить", () => {
    expect(go([across("wall-of-stone", 5, 5)])).toBeGreaterThan(11);
    expect(go([across("wall-of-stone", 0)], { goal: feet(0, 0, 10) })).toBeLessThan(20);
  });

  it("поштовх спиняє суцільна стіна, а важку місцевість він не помічає", () => {
    const push = (zones: ZoneShape[]) => findPushEnd(space, feet(0, 0, 0), [0, 1], toMm(10), HERO, buildMoveZones(zones, "fly").filter(({ isSolid }) => isSolid))!;
    expect(push([web])).toMatchObject({ movedMm: toMm(10), stoppedBy: null });
    expect(push([across("wall-of-force")]).stoppedBy).toBe("wall");
    expect(push([across("wall-of-force")]).movedMm).toBeLessThan(toMm(5));
  });

  it("у суцільній стіні ніхто не стає: ні сам, ні з гуртом", () => {
    const solid = buildMoveZones([across("wall-of-stone", 0)], "walk");
    expect(solid[0].isIn(findFreePlace(space, feet(0, 0, 0), HERO, solid)!.at, HERO)).toBe(false);
    const places = findGroupPlaces(space, feet(0, 0, 0), ["a", "b"].map((key) => ({ key, from: feet(0, 0, -8), body: HERO })), solid);
    expect([...places.values()].map(({ at }) => solid[0].isIn(at, HERO))).toEqual([false, false]);
  });
});

describe("огляд і дотик крізь стіну заклять", () => {
  const [near, far] = [feet(0, 3, 0), feet(0, 3, 10)];
  const isClear = (spell: string, blocks: number) => blockRays(space, [across(spell)]).isRayClear(near, far, blocks);

  it("вогонь закриває огляд, силова стіна — ефект, камінь — усе", () => {
    expect(["wall-of-fire", "wall-of-force", "wall-of-stone", "wind-wall"].map((spell) => [isClear(spell, BLOCKS_SIGHT), isClear(spell, BLOCKS_EFFECT)])).toEqual([[false, true], [true, false], [false, false], [true, true]]);
    expect(blockRays(space, [across("wall-of-stone")]).isRayClear(near, feet(5, 3, 1), BLOCKS_SIGHT)).toBe(true);
  });

  it("без стін простір той самий, бо за ним памʼятають граф ходьби", () => {
    expect(blockRays(space, [web, across("wind-wall")])).toBe(space);
    expect(listSightWalls([web, across("wall-of-fire"), across("wall-of-force")])).toHaveLength(1);
  });

  const look = (zones: readonly ZoneShape[], hour = 12, eyes: Vec3Mm[] = [feet(0, 0, 0)]) => buildWorldSight({ space, zones, document: { settings: { ...DEFAULT_WORLD_SETTINGS, hour }, nodes: [FLOOR] }, runtime: EMPTY_RUNTIME, eyes: eyes.map((at) => ({ at, body: HERO, darkvisionFeet: 120 })) });

  it("за стіною вогню не видно, а саму її видно й уночі, доки її не закриє інша", () => {
    const fire = across("wall-of-fire", 8);
    expect(look([fire]).findPointSight(far)).toBe("hidden");
    expect(look([fire]).findPointSight(feet(0, 3, 3))).toBe("bright");
    expect(look([fire], 0).isZoneSeen(fire)).toBe(true);
    expect(look([across("wall-of-stone", 4), fire], 0).isZoneSeen(fire)).toBe(false);
  });

  const cloud = (spell: string, z: number, volume: Partial<SpellVolume> = {}): ZoneShape => zone(spell, { shape: "sphere", origin: feet(0, 0, z), sizeFeet: 10, ...volume });
  const target = (z: number, x = 0) => ({ at: feet(x, 0, z), body: HERO });

  it("крізь туман і в туман не видно, а повз нього й саму хмару — видно", () => {
    const fog = cloud("fog-cloud", 20);
    expect([target(20), target(14), target(35), target(5), target(35, 30)].map(look([fog]).isBodySeen)).toEqual([false, false, false, true, true]);
    expect(look([fog]).isZoneSeen(fog)).toBe(true);
    expect(look([cloud("silence", 20)]).isBodySeen(target(35))).toBe(true);
  });

  /// Межа — сама геометрія: скільки б тіла не сховалось, видно того, чия частина справді поза хмарою.
  it("хто визирає з туману краєм голови чи вищий за нього, того видно", () => {
    expect([12, 14].map((z) => look([cloud("fog-cloud", 20)]).isBodySeen(target(z)))).toEqual([true, false]);
    const low = cloud("fog-cloud", 20, { origin: feet(0, -6, 20) });
    expect(look([low]).isBodySeen(target(20))).toBe(true);
    expect(look([low]).findPointSight(feet(0, 2, 20))).toBe("hidden");
  });

  it("усередині туману видно лише власну клітинку, а друге око допомагає", () => {
    const fog = cloud("darkness", 0);
    expect([target(4), target(8), target(15)].map(look([fog]).isBodySeen)).toEqual([true, false, false]);
    expect(look([fog]).isZoneSeen(fog)).toBe(true);
    expect(look([fog, cloud("fog-cloud", 30)]).isZoneSeen(cloud("fog-cloud", 30))).toBe(false);
    expect(look([fog], 12, [feet(0, 0, 0), feet(20, 0, 15)]).isBodySeen(target(15))).toBe(true);
    expect([isInMurk([fog], feet(0, 5, 0)), isInMurk([fog], feet(0, 5, 12)), isInMurk([cloud("silence", 0), across("wall-of-stone", 0)], feet(0, 5, 0))]).toEqual([true, false, false]);
  });

  it("над хмарою циліндра видно, збоку — ні, навіть коли око рівно на висоті цілі", () => {
    const { isRayClear } = blockRays(space, [cloud("sleet-storm", 20, { shape: "cylinder", heightFeet: 20 })]);
    const isOpen = (from: Vec3Mm, to: Vec3Mm) => isRayClear(from, to, BLOCKS_SIGHT);
    expect([isOpen(feet(0, 25, 0), feet(0, 25, 40)), isOpen(feet(0, 5, 0), feet(0, 5, 40)), isOpen(feet(0, 30, 20), feet(0, 5, 20)), isOpen(feet(0, 30, 0), feet(0, 5, 40)), isOpen(feet(0, 40, 0), feet(0, 19, 40))]).toEqual([true, false, false, false, true]);
    expect(isRayClear(feet(0, 5, 0), feet(0, 5, 40), BLOCKS_EFFECT)).toBe(true);
  });

  it("усі непрозорі зони, крім стін, круглі: іншу форму промінь не порахував би", () => {
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) {
      const murky = listZoneSpells(ruleset).filter((spell) => findZoneRule(ruleset, spell)!.blocks.includes("sight") && !findWall(ruleset, spell));
      expect(murky).toHaveLength(11);
      expect(murky.filter((spell) => !["sphere", "cylinder"].includes(findSpatialProfile(ruleset, spell)!.shape!.shape))).toEqual([]);
    }
  });
});

describe("місця, за якими шукають зону", () => {
  it.each<[string, SpellVolume]>([
    ["куля", { shape: "sphere", origin: feet(0, 0, 0), sizeFeet: 20 }],
    ["циліндр", { shape: "cylinder", origin: feet(0, 0, 0), sizeFeet: 10, heightFeet: 40 }],
    ["куб", { shape: "cube", origin: feet(0, 0, 0), sizeFeet: 20, yaw: 30 }],
    ["лінія", { shape: "line", origin: feet(0, 0, 0), sizeFeet: 60, widthFeet: 10, yaw: 90 }],
    ["конус", { shape: "cone", origin: feet(0, 0, 0), sizeFeet: 30, yaw: 200 }],
    ["ламана", across("wall-of-fire").volume],
    ["кільце", { shape: "wall", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 20, widthFeet: 1, bend: "ring" }],
    ["купол", { shape: "wall", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 10, widthFeet: 1, bend: "dome" }],
  ])("%s має їх кілька й усі поруч із нею", (_, volume) => {
    const spots = listZoneSpots(volume);
    expect(spots.length).toBeGreaterThan(4);
    expect(spots.every((spot) => spot.every(Number.isFinite) && Math.hypot(...spot) <= toMm(Math.max(volume.sizeFeet, volume.heightFeet ?? 0) * 1.6))).toBe(true);
  });
});
