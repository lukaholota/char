import { DataArrayTexture, Matrix4, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { findAimSpot } from "@/components/games/world3d/effects/find-chest";
import type { HeroGear } from "@/rules/world3d/heroes/items";
import { raiseHero, type Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (tone: never) => tone, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });

type Species = "human" | "dwarf" | "halfling";
const FRAMES = 60;
/// Захист показ починає так, щоб щит став на місце за мить до удару.
const BLOCK_LEAD = 0.034;
const SHIELD_POINTS = Array.from({ length: 140 }, (_, i) => new Vector3(-0.27 + (i % 10) * 0.06, -0.42 + Math.floor(i / 10) * 0.06, 0));
const STAFF_POINTS = Array.from({ length: 30 }, (_, i) => new Vector3(0, -1.11 + (1.96 * i) / 29, 0));
const LIMBS = [["head", "neck_01", 0.1], ["neck_01", "pelvis", 0.14], ["upperarm_l", "lowerarm_l", 0.05], ["lowerarm_l", "hand_l", 0.045], ["upperarm_r", "lowerarm_r", 0.05], ["lowerarm_r", "hand_r", 0.045], ["thigh_l", "calf_l", 0.08], ["thigh_r", "calf_r", 0.08]] as const;

function watchHero(walker: Walker, lookAt: Vector3, lookRadius: number, onFrame: () => void) {
  const update = walker.hero.update.bind(walker.hero);
  vi.spyOn(walker.hero, "update").mockImplementation((bearing, wind, seconds) => {
    const isMoving = update({ ...bearing, lookAt, lookRadius }, wind, seconds);
    walker.hero.root.updateMatrixWorld(true);
    onFrame();
    return isMoving;
  });
}
const findItemPlace = ({ hero: { root } }: Walker, item: string) => root.matrixWorld.clone().multiply(root.getObjectByName(item)!.matrix);
const placePoints = (points: Vector3[], place: Matrix4) => points.map((point) => point.clone().applyMatrix4(place));
const findGap = (some: Vector3[], others: Vector3[]) => Math.min(...some.flatMap((a) => others.map((b) => a.distanceTo(b))));

describe("удар самим щитом", () => {
  it.each(["human", "dwarf", "halfling"] as const)("%s: у мить дотику щит плазом до цілі й винесений уперед", async (species) => {
    const walker = await raiseHero({ main: null, off: "shield" } as HeroGear, species);
    const turns: number[] = [], reaches: number[] = [];
    watchHero(walker, new Vector3(0, 1.3, 1.5), 0.4, () => {
      const place = findItemPlace(walker, "shield"), face = new Vector3().setFromMatrixColumn(place, 2);
      turns.push(Math.abs((Math.atan2(face.x, face.z) * 180) / Math.PI));
      reaches.push(new Vector3().setFromMatrixPosition(place).z - walker.hero.root.position.z);
    });
    walker.go([{ pose: "armed", seconds: 1 }]);
    turns.length = reaches.length = 0;
    const contact = Math.round(walker.hero.play("bash") * FRAMES) - 1;
    walker.go([{ seconds: 1 }]);
    expect(turns[contact], "поворот щита від цілі, градуси").toBeLessThan(20);
    expect(Math.max(...reaches) - reaches[contact], "недовинос щита, м").toBeLessThan(0.08);
  });
});

type Guard = { shield: Vector3[]; limbs: { points: Vector3[]; girth: number }[] };
async function recordGuard(species: Species) {
  const foe = await raiseHero({ main: "sword", off: "shield" }, species), frames: Guard[] = [];
  watchHero(foe, new Vector3(0, 1.3, 1.5), 0.4, () => frames.push({
    shield: placePoints(SHIELD_POINTS, findItemPlace(foe, "shield")),
    limbs: LIMBS.map(([from, to, girth]) => ({ girth, points: [0, 0.25, 0.5, 0.75, 1].map((share) => foe.find(from).lerp(foe.find(to), share)) })),
  }));
  foe.go([{ pose: "armed", seconds: 1 }]);
  frames.length = 0;
  const raised = foe.hero.play("block");
  foe.go([{ seconds: 1.2 }]);
  return { frames, raised };
}

describe("промах посохом", () => {
  /// Радіус 1,275 — випад, на 0,35 м коротший: так ступають до цілі зі щитом.
  it.each([
    ["human", "human", 1.5, 0.4], ["human", "human", 1.5, 1.275], ["human", "human", 2.12, 0.4],
    ["dwarf", "human", 1.5, 0.4], ["halfling", "human", 1.5, 0.4], ["human", "dwarf", 1.5, 0.4], ["human", "halfling", 1.5, 0.4],
  ] as const)("%s проти %s за %s м, радіус %s: древко минає і щит, і тіло", async (species, foe, gap, radius) => {
    const { frames, raised } = await recordGuard(foe);
    const to = new Vector3(0, 1.3, gap);
    const aim = findAimSpot({ from: new Vector3(), to, volume: null, spell: null, damageType: "BLUDGEONING", targets: [{ key: "foe", feet: new Vector3(0, 0, gap), height: 1.8, radius: foe === "halfling" ? 0.32 : 0.4, outcome: "miss" }] })!;
    const walker = await raiseHero({ main: "staff", off: null }, species), toFoe = new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, gap).invert();
    let [time, contact, shieldGap, bodyGap] = [0, Infinity, Infinity, Infinity];
    watchHero(walker, aim, radius, () => {
      time += 1 / FRAMES;
      const since = Math.round((time - contact + raised + BLOCK_LEAD) * FRAMES);
      if (time < contact - 0.12 || !frames[since]) return;
      const staff = placePoints(STAFF_POINTS, toFoe.clone().multiply(findItemPlace(walker, "staff")));
      shieldGap = Math.min(shieldGap, findGap(staff, frames[since].shield));
      bodyGap = Math.min(bodyGap, ...frames[since].limbs.map(({ points, girth }) => findGap(staff, points) - girth));
    });
    walker.go([{ pose: "armed", seconds: 1 }]);
    time = 0;
    contact = walker.hero.play("bash");
    walker.go([{ seconds: contact + 0.45, yaw: Math.atan2(aim.x, aim.z) }]);
    expect(bodyGap, "до тіла, м").toBeGreaterThan(0.1);
    expect(shieldGap, "до щита, м").toBeGreaterThan(0.05);
  });

  it.each([[0.7, 1.5], [0.7, 2.25], [1.3, 2.25], [1.3, 3], [2, 3.75]])("ціль радіусом %s за %s м: древко не заходить у її коло", async (radius, gap) => {
    const aim = findAimSpot({ from: new Vector3(), to: new Vector3(0, 1.3, gap), volume: null, spell: null, damageType: "BLUDGEONING", targets: [{ key: "foe", feet: new Vector3(0, 0, gap), height: 2.7, radius, outcome: "miss" }] })!;
    const walker = await raiseHero({ main: "staff", off: null }, "human");
    let [time, contact, edgeGap] = [0, Infinity, Infinity];
    watchHero(walker, aim, radius, () => {
      time += 1 / FRAMES;
      if (time < contact - 0.12) return;
      const staff = placePoints(STAFF_POINTS, findItemPlace(walker, "staff"));
      edgeGap = Math.min(edgeGap, ...staff.map(({ x, z }) => Math.hypot(x, z - gap) - radius));
    });
    walker.go([{ pose: "armed", seconds: 1 }]);
    time = 0;
    contact = walker.hero.play("bash");
    walker.go([{ seconds: contact + 0.45, yaw: Math.atan2(aim.x, aim.z) }]);
    expect(edgeGap, "до краю тіла, м").toBeGreaterThan(0);
  });
});
