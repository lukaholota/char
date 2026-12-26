import { DataArrayTexture } from "three";
import { afterEach, expect, it, vi } from "vitest";
import type { ActorFigure } from "@/components/games/world3d/actors/actor-figure";
import { STANDING, takePosture } from "@/components/games/world3d/actors/posture";
import { raiseHero } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, loadGrain: load, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

const LYING = 0.6;
/// Лікоть, що несе вагу, вищий за найнижчий щонайбільше на стільки; у довжинах ноги.
const LOADED = 0.025;

it("збитий з ніг лягає, повзе й підводиться без стрибків пози", async () => {
  const walker = await raiseHero();
  const standing = walker.find("head").y;
  const lies = walker.go([{ prone: true, seconds: 2 }]);
  expect(lies.high).toBeLessThan(LYING);
  expect(lies.low).toBeGreaterThan(-0.03);
  expect(lies.jump).toBeLessThan(15);

  const crawls = walker.go([{ speed: 1.3, seconds: 3 }]);
  expect(crawls.high).toBeLessThan(LYING);
  expect(crawls.jump).toBeLessThan(15);

  const stands = walker.go([{ prone: false, seconds: 3 }]);
  expect(walker.find("head").y).toBeCloseTo(standing, 1);
  expect(stands.jump).toBeLessThan(15);
});

it.each(["halfElf", "dwarf", "halfling", "halfOrc"] as const)("%s повзе на ліктях, а не ковзає", async (species) => {
  const walker = await raiseHero({ main: "mace", off: null }, species);
  walker.go([{ prone: true, isInstant: true, seconds: 0.5 }, { speed: 1.3, seconds: 1.5 }]);
  const frames = Array.from({ length: 160 }, () => {
    walker.go([{ speed: 1.3, seconds: 1 / 120 }]);
    return [walker.find("lowerarm_l"), walker.find("lowerarm_r")];
  });
  const lowest = Math.min(...frames.flat().map(({ y }) => y));
  const slips = [0, 1].flatMap((side) => frames.slice(1).flatMap((frame, at) => {
    const [before, now] = [frames[at][side], frame[side]];
    return Math.max(before.y, now.y) < lowest + LOADED * walker.hero.rig.leg ? [Math.hypot(now.x - before.x, now.z - before.z)] : [];
  }));
  expect(slips.length).toBeGreaterThan(40);
  expect(slips.reduce((sum, slip) => sum + slip, 0)).toBeLessThan(0.05);
});

it.each(["halfElf", "dwarf"] as const)("%s відштовхується носком, що стоїть, а коліна й стопи не йдуть під підлогу", async (species) => {
  const walker = await raiseHero({ main: "mace", off: null }, species);
  const sole = walker.hero.rig.findRest("ball_l").y;
  walker.go([{ prone: true, isInstant: true, seconds: 0.5 }, { speed: 1.3, seconds: 1.5 }]);
  const frames = Array.from({ length: 160 }, () => {
    walker.go([{ speed: 1.3, seconds: 1 / 120 }]);
    return ["ball_l", "ball_r", "calf_l", "calf_r"].map((bone) => walker.find(bone));
  });
  expect(Math.min(...frames.flatMap(([left, right]) => [left.y, right.y]))).toBeGreaterThan(sole - 0.003);
  expect(Math.min(...frames.flatMap(([, , left, right]) => [left.y, right.y]))).toBeGreaterThan(0.025);
  for (const side of [0, 1]) {
    const standing = frames.slice(1).filter((frame, at) => frame[side].distanceTo(frames[at][side]) < 0.001);
    expect(standing.length).toBeGreaterThan(5);
  }
});

it("зупинившись будь-де у гребку, лежачий не тягне ліктів по землі", async () => {
  for (const crawled of [1.5, 1.65, 1.8, 1.95, 2.1, 2.25]) {
    const walker = await raiseHero();
    walker.go([{ prone: true, isInstant: true, seconds: 0.5 }]);
    walker.go([{ speed: 1.3, seconds: crawled }]);
    const frames = Array.from({ length: 120 }, () => {
      walker.go([{ speed: 0, seconds: 1 / 120 }]);
      return [walker.find("lowerarm_l"), walker.find("lowerarm_r")];
    });
    /// До 4 см — це дуга, якою опускається піднята рука; усе понад неї — ковзання.
    const lowest = Math.min(...frames.flat().map(({ y }) => y));
    const slips = [0, 1].map((side) => frames.slice(1).reduce((sum, frame, at) => {
      const [before, now] = [frames[at][side], frame[side]];
      return Math.max(before.y, now.y) < lowest + LOADED * walker.hero.rig.leg ? sum + Math.hypot(now.x - before.x, now.z - before.z) : sum;
    }, 0));
    expect(Math.max(...slips)).toBeLessThan(0.045);
  }
});

it("хто вже лежав, входить у світ лежачи", async () => {
  const walker = await raiseHero();
  walker.go([{ prone: true, isInstant: true, seconds: 1 / 120 }]);
  expect(walker.find("head").y).toBeLessThan(LYING);
});

it("лежачий бʼє з коліна й знову лягає", async () => {
  const walker = await raiseHero();
  walker.go([{ pose: "armed", seconds: 1.5 }, { prone: true, isInstant: true, seconds: 0.5 }]);
  const lying = walker.find("head").y;
  walker.go([{ act: "slash", seconds: 0.5 }]);
  expect(walker.find("head").y).toBeGreaterThan(lying + 0.3);
  walker.go([{ seconds: 3 }]);
  expect(walker.find("head").y).toBeCloseTo(lying, 1);
});

it("непритомний падає горілиць, а не на лікті", async () => {
  const walker = await raiseHero();
  walker.go([{ act: "fall", seconds: 3 }]);
  const fallen = walker.find("head").y;
  walker.go([{ prone: true, seconds: 2 }]);
  expect(walker.find("head").y).toBeCloseTo(fallen, 2);
});

it("поза змінюється лише там, де змінився стан, і в правильному порядку", () => {
  const calls: string[] = [];
  const figure = { setDown: (isDown: boolean, isInstant: boolean) => calls.push(`down ${isDown} ${isInstant}`), setProne: (isProne: boolean) => calls.push(`prone ${isProne}`) } as unknown as ActorFigure;
  const fallen = { isDown: true, conditions: ["unconscious", "prone"] };
  takePosture(figure, STANDING, fallen, true);
  takePosture(figure, fallen, STANDING, false);
  takePosture(figure, STANDING, STANDING, false);
  expect(calls).toEqual(["down true true", "prone true", "prone false", "down false false"]);
});
