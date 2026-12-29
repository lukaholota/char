import { Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { raiseHero, type Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
afterEach(() => vi.unstubAllGlobals());

const RUN = 4.5;
const WALK = 2.2;

describe("плащ на ходу", () => {
  it.each([["прямо", 0], ["після розвороту", Math.PI], ["після повороту вбік", Math.PI / 2]])("на старті бігу не злітає віялом: %s", async (_name, yaw) => {
    const walker = await raiseHero();
    expect(measureLift(walker)).toBeLessThan(20);
    expect(findHighestLift(walker, RUN, yaw)).toBeLessThan(55);
  });

  it("у бігу відлітає помітніше, ніж у ході", async () => {
    const [walked, ran] = [findHighestLift(await raiseHero(), WALK, 0), findHighestLift(await raiseHero(), RUN, 0)];
    expect(walked).toBeGreaterThan(15);
    expect(ran).toBeGreaterThan(walked);
  });

  it("у бігу не заламується: різкий згин вивертає складки підкладкою назовні", async () => {
    const walker = await raiseHero();
    const bends = Array.from({ length: 30 }, () => {
      walker.go([{ speed: 5, yaw: 0, seconds: 0.05 }]);
      return findSharpestBend(walker);
    });
    expect(Math.max(...bends)).toBeLessThan(20);
  });

  it.each([0.4, 0.7, 1])("не застрягає в тулубі, коли героя відсунуло назад на %s м", async (metres) => {
    const walker = await raiseHero({ ...DEFAULT_APPEARANCE.slots, main: "greatsword", off: null });
    walker.go([{ pose: "armed", seconds: 1 }]);
    walker.spot.z -= metres;
    walker.go([{ seconds: 1.5 }]);
    expect(findShallowest(walker)).toBeGreaterThan(0.05);
  });

  it("на крутому схилі звисає, а не лягає на спину разом із тулубом", async () => {
    const walker = await raiseHero(undefined, undefined, (_x, _y, z) => z * Math.tan(0.93));
    const climb = { way: "climb", speed: 1.08, rise: 1.44 } as const;
    walker.go([{ ...climb, seconds: 2 }]);
    const lifts = Array.from({ length: 20 }, () => {
      walker.go([{ ...climb, seconds: 0.05 }]);
      return measureLift(walker);
    });
    expect(lifts.reduce((sum, lift) => sum + lift, 0) / lifts.length).toBeLessThan(35);
  });

  it.each([["стоячи", 0, -0.7], ["стоячи, далеко", 0, 5], ["у бігу", RUN, -0.7], ["у бігу, вперед", RUN, 0.7]])("поправка місця не смикає тканину: %s", async (_name, speed, metres) => {
    const [moved, calm] = [await raiseHero(), await raiseHero()];
    for (const walker of [moved, calm]) walker.go([{ speed, yaw: 0, seconds: 1 }]);
    moved.spot.z += metres;
    moved.hero.motion.jumpTo();
    for (const seconds of [1 / 60, 0.1, 0.4]) {
      for (const walker of [moved, calm]) walker.go([{ speed, yaw: 0, seconds }]);
      expect(findWidestGap(moved, calm)).toBeLessThan(0.03);
    }
  });
});

function findHighestLift(walker: Walker, speed: number, yaw: number): number {
  return Math.max(...Array.from({ length: 30 }, () => {
    walker.go([{ speed, yaw, seconds: 0.05 }]);
    return measureLift(walker);
  }));
}

/// Найбільший кут від вертикалі між плечем і подолом, у градусах.
function measureLift({ hero }: Walker): number {
  const spots = (chain: number) => ["0", "4"].map((link) => hero.rig.findSpot(`cape_${chain}_${link}`));
  return Math.max(...Array.from({ length: 5 }, (_, chain) => {
    const [top, low] = spots(chain);
    const fall = new Vector3().subVectors(low, top);
    return (Math.atan2(Math.hypot(fall.x, fall.z), -fall.y) * 180) / Math.PI;
  }));
}

/// Наскільки метрів розійшлися однакові вузли двох плащів відносно своїх героїв.
function findWidestGap(one: Walker, other: Walker): number {
  return Math.max(...[0, 1, 2, 3, 4].flatMap((chain) => [0, 1, 2, 3, 4].map((link) => {
    const [a, b] = [one, other].map(({ hero }) => hero.rig.findSpot(`cape_${chain}_${link}`));
    return a.distanceTo(b);
  })));
}

/// Найбільший кут між сусідніми ланками ланцюжка, у градусах.
function findSharpestBend({ hero: { rig } }: Walker): number {
  return Math.max(...Array.from({ length: 5 }, (_, chain) => {
    const spots = [0, 1, 2, 3, 4].map((link) => rig.findSpot(`cape_${chain}_${link}`));
    const links = spots.slice(1).map((spot, at) => new Vector3().subVectors(spot, spots[at]));
    return Math.max(...links.slice(1).map((link, at) => (link.angleTo(links[at]) * 180) / Math.PI));
  }));
}

/// Наскільки метрів позаду осі тулуба лежить найближча до неї точка середини плаща; відʼємне — плащ у грудях.
function findShallowest({ hero: { rig } }: Walker): number {
  const [low, top] = ["pelvis", "spine_03"].map((bone) => rig.findSpot(bone).clone());
  const axis = top.sub(low).normalize();
  const back = new Vector3(0, 0, -1).applyQuaternion(rig.findTurn("spine_02"));
  back.addScaledVector(axis, -back.dot(axis)).normalize();
  return Math.min(...[1, 2, 3].flatMap((chain) => [1, 2, 3, 4].map((link) => rig.findSpot(`cape_${chain}_${link}`).clone().sub(low).dot(back))));
}
