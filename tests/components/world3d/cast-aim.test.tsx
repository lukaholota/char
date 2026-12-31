import { DataArrayTexture, Group, PerspectiveCamera, Scene, Vector3 } from "three";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorFigure, FigureBearing } from "@/components/games/world3d/actors/actor-figure";
import type { WorldPerson } from "@/components/games/world3d/actors/people";
import { EffectClouds } from "@/components/games/world3d/effects/effect-clouds";
import { EffectRibbons } from "@/components/games/world3d/effects/effect-ribbons";
import { findChest } from "@/components/games/world3d/effects/find-chest";
import { findCuePresentation, openEffects } from "@/components/games/world3d/effects/open-effects";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import type { FloatText } from "@/components/games/world3d/staging/float-text";
import { StageShow, type Plan } from "@/components/games/world3d/staging/stage-show";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import type { Beat } from "@/rules/world3d/combat/beats";
import type { WorldActorView } from "@/rules/world3d/protocol";
import { findCastShape, findSpatialProfile, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";
import type { AreaShape } from "@/rules/game-areas";
import { findDirection, type SpellVolume, type VolumeShape } from "@/rules/world3d/volumes";
import { raiseHero } from "./hero-bench";

const shelf = vi.hoisted((): { figure: unknown } => ({ figure: null }));
vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.mock("@/components/games/world3d/actors/portrait-figure", () => ({ PortraitFigure: function PortraitFigure() { return shelf.figure; } }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ ActorLabel: class { show() {} place() {} remove() {} } }));
vi.mock("@/components/games/world3d/actors/actor-ring", () => ({ ActorRing: class { mark() {} drape() {} float() {} dispose() {} } }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

import { ActorCrew } from "@/components/games/world3d/actors/actor-crew";

const FRAME = 1 / 60;
const EDITIONS = ["RULES_2014", "RULES_2024"] as const;
const AREAS: Partial<Record<VolumeShape, AreaShape>> = { cone: "cone", line: "line", cube: "square" };
/// Не північ: на неї дивиться й той, хто не знає, куди бити.
const AIM_DEGREES = 110;
const TURNS = [0, 90, 180, 265];
/// Ціль у грудях навпроти й гоблін біля самих ніг.
const PITCHES = [-8, -40];
const MOST_AWAY_DEGREES = 15;
const MOST_FROM_PALM_METERS = 0.1;
const STRETCHED = 0.8;
const CASTER_RADIUS_MM = 400;

const DIRECTED = EDITIONS.flatMap((ruleset) => PROFILED_SPELLS.flatMap((spell) => {
  const shape = findSpatialProfile(ruleset, spell)?.shape;
  const area = shape && AREAS[shape.shape];
  if (!shape || !area || !findCastShape(ruleset, spell, { shape: area, sizeFeet: shape.sizeFeet }).isFromCaster) return [];
  return [{ ruleset, spell, shape }];
}));

const hero = { walker: null as Awaited<ReturnType<typeof raiseHero>> | null };
beforeAll(async () => { hero.walker = await raiseHero({ main: "rapier", off: null }); });
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => pen }) });
});
afterEach(() => vi.restoreAllMocks());

function dressFigure(): ActorFigure {
  const { hero: body } = hero.walker!;
  body.motion.rest();
  return {
    root: new Group(), height: 1.75, play: (act) => body.play(act), setDown: () => undefined, setAlert: () => undefined, jumpTo: () => undefined, dispose: () => undefined,
    update: ({ spot, yaw, speed, way, lookAt }: FigureBearing, wind: Vector3, seconds: number) => body.update({ spot, yaw, speed, way, lookAt }, wind, seconds),
    findForwardHand: () => body.motion.findForwardHand(),
  };
}

function aimVolume({ shape }: (typeof DIRECTED)[number], chest: Vector3, pitch: number): SpellVolume {
  const [x, y, z] = chest.toArray().map((meters) => Math.round(meters * 1000));
  const isCube = shape.shape === "cube";
  const [ax, , az] = findDirection(AIM_DEGREES);
  return { ...shape, origin: isCube ? [Math.round(x + ax * CASTER_RADIUS_MM), y, Math.round(z + az * CASTER_RADIUS_MM)] : [x, y, z], yaw: AIM_DEGREES, pitch: isCube ? 0 : pitch };
}

const findAway = (yaw: number) => {
  const away = yaw - (AIM_DEGREES * Math.PI) / 180;
  return Math.abs((Math.atan2(Math.sin(away), Math.cos(away)) * 180) / Math.PI);
};

/// Справжні постановка, розворот і кістяк; міряємо кадр, у якому закляття зривається.
function castFrom(facing: number, cast: (typeof DIRECTED)[number], pitch: number) {
  shelf.figure = dressFigure();
  const stage = { waters: { follow: vi.fn() }, scene: new Scene(), settle: async () => {}, shared: createSharedUniforms(), quality: "high", thrift: 0, cutaway: { isWhole: true, isPointHidden: () => false }, space: { listSurfaces: () => [], listAllSurfaces: () => [], findWaterTop: () => null, findRayHit: () => null }, rig: { now: { yaw: 0, pitch: 0.7 } } } as unknown as WorldStage;
  const crew = new ActorCrew({ stage, overlay: {} as HTMLElement, isCalm: false, wake: vi.fn() });
  const person = { name: "Чаклун", tone: "hero", isDown: false, isFighting: true, health: null, conditions: [] } as unknown as WorldPerson;
  crew.show([{ key: "hero:1", at: [0, 0, 0], facing: (AIM_DEGREES + facing) % 360, revision: 1, size: "MEDIUM", mode: "walk", look: null, move: null } as unknown as WorldActorView], new Map([["hero:1", person]]), null);
  const caster = crew.find("hero:1")!;
  const effects = openEffects({ quality: "high", isCalm: false, wake: vi.fn(), crew, stage } as never);
  const camera = new PerspectiveCamera();
  const move = () => crew.update(FRAME, camera, 0, { width: 100, height: 100 }, new Vector3());
  for (let frame = 0; frame < 20; frame += 1) move();

  const volume = aimVolume(cast, findChest(caster), pitch);
  const starts: Vector3[] = [];
  const flames: (() => Vector3)[] = [];
  const beat = { seq: 1, kind: "attack", damageType: null, targets: [], cue: { spell: cast.spell, volume } } as unknown as Beat;
  const show = new StageShow({ crew, effects, sound: { play: () => () => undefined } } as unknown as WorldContext, { show: vi.fn() } as unknown as FloatText, { beat, attacker: caster, aimed: [], ruleset: cast.ruleset, isFollowUp: false } as Plan);
  vi.spyOn(EffectClouds.prototype, "show").mockImplementation(({ at, volume: zone, hold }) => {
    if (!zone || zone.shape === "cube") return;
    const findStart = () => at.clone().addScaledVector(new Vector3(...findDirection(zone.yaw, zone.pitch)), hold?.w ?? 0).add(hold ?? new Vector3());
    starts.push(findStart());
    if (hold) flames.push(findStart);
  });
  vi.spyOn(EffectRibbons.prototype, "draw").mockImplementation(({ mode, points }) => (mode === "bolt" && starts.push(points[0].clone()), 0));
  const windup = findCuePresentation({ ruleset: cast.ruleset, spell: cast.spell, damageType: null, from: findChest(caster), to: new Vector3(), volume, targets: [], seed: 1 }).windupMs / 1000;
  let sinceFlight: number | null = null;
  const play = vi.spyOn(effects, "play");
  for (let frame = 0; frame < 240 && (sinceFlight === null || sinceFlight < windup); frame += 1) {
    move();
    show.update(FRAME);
    effects.update(FRAME);
    if (play.mock.calls.length) sinceFlight = (sinceFlight ?? -FRAME) + FRAME;
  }
  const away = findAway(caster.yaw);
  const palm = caster.figure.findForwardHand!()!;
  let lateAway = away;
  const axis = new Vector3(...findDirection(volume.yaw, volume.pitch));
  const chest = findChest(caster);
  let [farthest, flameGap] = [0, 0];
  for (let frame = 0; frame < 300 && hero.walker!.hero.motion.isActing; frame += 1) {
    move();
    effects.update(FRAME);
    const reached = caster.figure.findForwardHand!()!;
    const stretch = reached.clone().sub(chest).dot(axis);
    farthest = Math.max(farthest, stretch);
    if (flames.length && stretch >= farthest * STRETCHED) flameGap = Math.max(flameGap, flames[0]().distanceTo(reached));
    lateAway = Math.max(lateAway, findAway(caster.yaw));
  }
  return { away, lateAway, palm, starts, flameGap };
}

describe("напрямлені закляття", () => {
  it("є серед конусів, ліній і хвиль обох редакцій", () => {
    expect(new Set(DIRECTED.map(({ shape }) => shape.shape))).toEqual(new Set(["cone", "line", "cube"]));
  });

  it.each(DIRECTED)("$ruleset $spell: у мить випуску заклинач стоїть обличчям до осі, а показ починається в долоні", (cast) => {
    for (const [index, facing] of TURNS.entries()) {
      const { away, lateAway, palm, starts, flameGap } = castFrom(facing, cast, PITCHES[index % PITCHES.length]);
      expect(away, `кут від ${facing}°`).toBeLessThanOrEqual(MOST_AWAY_DEGREES);
      expect(lateAway, `до кінця жесту, ${facing}°`).toBeLessThanOrEqual(MOST_AWAY_DEGREES);
      const [first] = starts;
      if (first) expect(first.distanceTo(palm), `від долоні, ${facing}°`).toBeLessThanOrEqual(MOST_FROM_PALM_METERS);
      expect(flameGap, `полумʼя від випростаної долоні, ${facing}°`).toBeLessThanOrEqual(MOST_FROM_PALM_METERS);
    }
  });
});
