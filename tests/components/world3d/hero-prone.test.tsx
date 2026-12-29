import { DataArrayTexture } from "three";
import { afterEach, expect, it, vi } from "vitest";
import type { ActorFigure } from "@/components/games/world3d/actors/actor-figure";
import { STANDING, takePosture } from "@/components/games/world3d/actors/posture";
import { raiseHero } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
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

const LIMBS = ["lowerarm_l", "lowerarm_r", "hand_l", "hand_r", "calf_l", "calf_r", "ball_l", "ball_r"];
const findMiddle = (list: number[]) => [...list].sort((one, other) => one - other)[Math.floor(list.length / 2)];

/// Як високо над землею тримаються руки й ноги: лежачого, повзучого й непритомного.
async function measureLimbs(yaw: number, degrees: number) {
  const slope = (degrees * Math.PI) / 180, ground = (_x: number, _y: number, z: number) => z * Math.tan(slope);
  const walker = await raiseHero({ main: null, off: null }, "halfElf", ground);
  const measure = () => LIMBS.map((bone) => { const { x, y, z } = walker.find(bone); return (y - ground(x, y, z)) * Math.cos(slope); });
  walker.go([{ yaw, seconds: 1.5 }, { yaw, prone: true, isInstant: true, seconds: 1 }]);
  const lying = measure();
  walker.go([{ yaw, speed: 1.3, seconds: 1.5 }]);
  const frames = Array.from({ length: 160 }, () => { walker.go([{ yaw, speed: 1.3, seconds: 1 / 120 }]); return measure(); });
  walker.go([{ yaw, prone: false, isInstant: true, seconds: 1 }, { yaw, act: "fall", seconds: 3 }]);
  return { lying, crawling: LIMBS.map((_, at) => findMiddle(frames.map((frame) => frame[at]))), fallen: measure() };
}

it.each([["угору", 0], ["униз", Math.PI], ["поперек", Math.PI / 2]] as const)("на схилі 20° голова %s: руки й ноги лежать на землі, як на рівному", async (_name, yaw) => {
  const [flat, sloping] = [await measureLimbs(yaw, 0), await measureLimbs(yaw, 20)];
  for (const [state, limit] of [["lying", 0.03], ["fallen", 0.03], ["crawling", 0.06]] as const) LIMBS.forEach((bone, at) => {
    expect(Math.abs(sloping[state][at] - flat[state][at]), `${state} ${bone}`).toBeLessThan(limit);
  });
});

it("на краю обриву лежачий не нахиляється в порожнечу", async () => {
  const [level, edge] = [await raiseHero(), await raiseHero(undefined, undefined, (_x, _y, z) => (z > 0.3 ? -3 : 0))];
  for (const walker of [level, edge]) walker.go([{ prone: true, isInstant: true, seconds: 1 }]);
  expect(edge.find("head").distanceTo(level.find("head"))).toBeLessThan(0.01);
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

it.each([["угору", 0], ["униз", Math.PI]] as const)("непритомний, що лежав на схилі 20° ногами %s, підводиться без стрибка й не крізь землю", async (_name, yaw) => {
  const watchRise = async (degrees: number) => {
    const ground = (_x: number, _y: number, z: number) => z * Math.tan((degrees * Math.PI) / 180);
    const walker = await raiseHero(undefined, undefined, ground);
    walker.go([{ yaw, seconds: 1.5 }, { yaw, act: "fall", seconds: 3 }]);
    let [depth, turn] = [Infinity, 0];
    for (let frame = 0; frame < 120; frame += 1) {
      const { jump } = walker.go([{ yaw, seconds: 1 / 120, ...(!frame && { act: "rise" as const }) }]);
      turn = Math.max(turn, jump);
      for (const bone of ["pelvis", "spine_03", "head"]) { const { x, y, z } = walker.find(bone); depth = Math.min(depth, y - ground(x, y, z)); }
    }
    return { depth, turn };
  };
  const [flat, sloping] = [await watchRise(0), await watchRise(20)];
  expect(sloping.depth).toBeGreaterThan(flat.depth - 0.05);
  expect(sloping.turn).toBeLessThan(flat.turn + 1);
});
