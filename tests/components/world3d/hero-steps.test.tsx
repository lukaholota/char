import { DataArrayTexture, Matrix4, Quaternion, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Walk } from "@/components/games/world3d/actors/walk";
import { findGrip } from "@/components/games/world3d/hero/tailored-carry";
import { ACTS, type ActName } from "@/components/games/world3d/motion/hero-acts";
import { findArms } from "@/components/games/world3d/motion/weapon-acts";
import type { HeroGear } from "@/rules/world3d/heroes/items";
import { FootPlanter } from "@/components/games/world3d/motion/foot-planter";
import { findActorBody } from "@/rules/world3d/actor-body";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { flat, raiseHero, stairs } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

const [LARGEST_SLIP, LARGEST_JUMP, LARGEST_STAIR_JUMP] = [0.05, 15.6, 20];

describe("опорна стопа не ковзає, а поза не стрибає", () => {
  it.each([1.2, 2, 3.6])("рушає, йде %s м/с і стає", async (speed) => {
    const walked = (await raiseHero()).go([{ seconds: 0.5 }, { speed, seconds: 2 }, { seconds: 1 }]);
    expect(walked.slip).toBeLessThan(LARGEST_SLIP);
    expect(walked.jump, walked.jumped).toBeLessThan(LARGEST_JUMP);
  });

  it("розвертається на місці й зрізає ріг на бігу", async () => {
    const walked = (await raiseHero()).go([{ yaw: Math.PI, seconds: 1.5 }, { speed: 3.6, seconds: 1 }, { speed: 3.6, yaw: Math.PI / 2, seconds: 1 }]);
    expect(walked.slip).toBeLessThan(LARGEST_SLIP);
    expect(walked.jump, walked.jumped).toBeLessThan(LARGEST_JUMP);
  });

  it("після розвороту на 180° біжить уперед, а не боком; на місці й на малих кутах повертається, як раніше", async () => {
    const findHeading = async (from: number, speed: number, seconds: number) => {
      const walker = await raiseHero();
      walker.go([{ yaw: from, seconds: 1.5 }, { speed, yaw: 0, seconds }]);
      const ahead = new Vector3(0, 0, 1).applyQuaternion(walker.hero.root.quaternion);
      return Math.abs(Math.atan2(ahead.x, ahead.z) * 180) / Math.PI;
    };
    expect(await findHeading(Math.PI, 3.6, 0.2)).toBeGreaterThan(110);
    expect(await findHeading(Math.PI, 3.6, 0.45)).toBeLessThan(65);
    expect(await findHeading(Math.PI, 0, 0.45)).toBeGreaterThan(80);
    expect(await findHeading(Math.PI / 3, 3.6, 0.15)).toBeCloseTo(await findHeading(Math.PI / 3, 0, 0.15), 5);
  });

  it("сходить сходами: стопа на сходинці, а не в ній", async () => {
    const walker = await raiseHero(undefined, undefined, stairs);
    const walked = walker.go([{ speed: 2.4, seconds: 2 }, { seconds: 1 }]);
    expect(walked.slip).toBeLessThan(LARGEST_SLIP);
    for (const bone of ["ball_l", "ball_r"]) {
      const { x, y, z } = walker.find(bone);
      expect(y - stairs(x, y, z)).toBeGreaterThan(-0.02);
    }
  });

  it.each(["halfElf", "dwarf"] as const)("%s біжить сходами вгору й униз не різкіше, ніж рівним", async (species) => {
    for (const ground of [stairs, (x: number, y: number, z: number) => stairs(x, y, 4 - z)]) {
      const walked = (await raiseHero(undefined, species, ground)).go([{ speed: 3.6, seconds: 1.4 }, { seconds: 1 }]);
      expect(walked.jump, walked.jumped).toBeLessThan(LARGEST_STAIR_JUMP);
    }
  });

  it.each([["рівним", flat, LARGEST_JUMP, "rest"], ["рівним у бойовій стійці", flat, LARGEST_JUMP, "armed"], ["сходами", stairs, LARGEST_STAIR_JUMP, "rest"]] as const)("%s: спиняється в будь-якій фазі й рушає, не доставши", async (_, ground, largestJump, pose) => {
    for (const stopping of [0.05, 0.15, 0.25, 0.5]) {
      const walker = await raiseHero(undefined, undefined, ground);
      walker.go([{ pose, seconds: 1.5 }]);
      for (let stop = 0; stop < 4; stop += 1) {
        const walked = walker.go([{ speed: 3.6, seconds: 0.4 + stop * 0.1 }, { seconds: stopping }]);
        expect(walked.slip, `зупинка ${stop} на ${stopping} с`).toBeLessThan(LARGEST_SLIP);
        expect(walked.jump, `зупинка ${stop} на ${stopping} с, ${walked.jumped}`).toBeLessThan(largestJump);
      }
    }
  });

  it("зі зброєю напоготові й назад", async () => {
    const walked = (await raiseHero({ main: "greatsword", off: null })).go([{ pose: "armed", seconds: 1.5 }, { pose: "rest", seconds: 1.5 }]);
    expect(walked.slip).toBeLessThan(LARGEST_SLIP);
    expect(walked.jump, walked.jumped).toBeLessThan(LARGEST_JUMP);
  });
});

it("напіврослик не просідає, коли з місця рушає бігом", async () => {
  const walker = await raiseHero({ main: "dagger", off: null }, "halfling");
  const standing = walker.find("pelvis").y;
  let lowest = standing;
  for (let frame = 0; frame < 30; frame += 1) {
    walker.go([{ speed: 3.6, seconds: 1 / 120 }]);
    lowest = Math.min(lowest, walker.find("pelvis").y);
  }
  expect(lowest).toBeGreaterThan(standing * 0.75);
});

it("світ пересунув героя посеред бігу: стопи не тягнуться на старе місце, таз не сідає", async () => {
  const walker = await raiseHero();
  const findLowestPelvis = (frames: number, speed = 3.6) => Math.min(...Array.from({ length: frames }, () => {
    walker.go([{ speed, seconds: 1 / 120 }]);
    return walker.find("pelvis").y;
  }));
  findLowestPelvis(60);
  const calm = findLowestPelvis(60);
  for (const [x, y, z] of [[0, 0, 0.7], [0, 0, -0.7], [0.7, 0, 0], [0, 0, 40]]) for (let phase = 0; phase < 4; phase += 1) {
    findLowestPelvis(30 + phase * 5);
    walker.spot.add(new Vector3(x, y, z));
    expect(calm - findLowestPelvis(20), `зсув ${x}, ${z}, фаза ${phase}`).toBeLessThan(0.05);
  }
  expect(calm - findLowestPelvis(60, 12), "довгий шлях стискають у 9 с, і він швидший за межу").toBeLessThan(0.05);
});

it("біг, випад на бігу й рідкі кадри не схожі на перенесення: стопи лишаються на місці", async () => {
  const walker = await raiseHero({ main: "sword", off: null });
  const forget = vi.spyOn(FootPlanter.prototype, "forget");
  walker.go([{ pose: "armed", seconds: 1 }, { speed: 3.6, seconds: 1 }, { act: "slash", speed: 3.6, seconds: 1 }, { act: "slash", seconds: 2 }, { speed: 3.6, seconds: 0.5 }]);
  const advance = (seconds: number) => {
    walker.spot.z += 3.6 * seconds;
    walker.hero.update({ spot: walker.spot.clone(), yaw: 0, speed: 3.6, lookAt: null }, new Vector3(), seconds);
  };
  for (const seconds of [0, 0.001, 0.1, 0.25]) for (let frame = 0; frame < 5; frame += 1) advance(seconds);
  expect(forget).not.toHaveBeenCalled();
  walker.spot.z += 0.7;
  advance(1 / 60);
  expect(forget).toHaveBeenCalledTimes(1);
  forget.mockRestore();
});

/// Ціль стоїть за gap метрів перед початковим місцем героя; погляд відпускає її після FACE_SECONDS, як ActorCrew.
function aimAt(walker: Awaited<ReturnType<typeof raiseHero>>, gap: number, { radius, onFrame }: { radius?: number; onFrame?: () => void } = {}) {
  const [update, spot] = [walker.hero.update.bind(walker.hero), new Vector3(0, 1.3, gap)];
  vi.spyOn(walker.hero, "update").mockImplementation((bearing, wind, seconds) => {
    const updated = update({ ...bearing, lookAt: spot, lookRadius: radius }, wind, seconds);
    walker.hero.root.updateMatrixWorld(true);
    onFrame?.();
    return updated;
  });
}

/// Кожна зброя з її рухами й довжиною леза від долоні; без зброї бʼє сама кисть, тож число — її товщина разом зі щитом.
const STRIKES: [string, HeroGear, ActName, number][] = [
  ["меч навскіс", { main: "sword", off: null }, "slash", 0.86], ["меч уколом", { main: "sword", off: null }, "cut", 0.86], ["меч зверху", { main: "sword", off: null }, "chop", 0.86],
  ["рапіра", { main: "rapier", off: null }, "cut", 1], ["кинджал навскіс", { main: "dagger", off: null }, "slash", 0.3], ["кинджал зверху", { main: "dagger", off: null }, "chop", 0.3],
  ["сокира", { main: "axe", off: null }, "chop", 0.45], ["молот", { main: "hammer", off: null }, "bash", 0.45], ["булава", { main: "mace", off: null }, "bash", 0.49],
  ["булава зі щитом", { main: "mace", off: "shield" }, "bash", 0.49], ["дворучний меч", { main: "greatsword", off: null }, "slash", 1.16], ["дворучний меч зі щитом", { main: "greatsword", off: "shield" }, "slash", 1.16], ["посох", { main: "staff", off: null }, "bash", 0.62],
  ["спис", { main: "spear", off: null }, "cut", 1.16], ["два кинджали", { main: "dagger", off: "dagger" }, "slash", 0.3], ["кулак", { main: null, off: null }, "bash", 0.05], ["щит", { main: null, off: "shield" }, "bash", 0.08],
];
const [DAGGER, FIST] = [STRIKES[4], STRIKES[15]];
/// Як близько зброя підходить до осі цілі в мить дотику, наскільки вперед виносить голову й коли удар на піку: зброя летить найшвидше, гола рука винесена найдалі. fall — на скільки метрів за секунду опускається кінчик у мить дотику.
async function strike([, gear, act, blade]: (typeof STRIKES)[number], { species = "human", gap = 1.5, radius = 0.4 }: { species?: "human" | "halfling" | "dwarf"; gap?: number; radius?: number } = {}) {
  const walker = await raiseHero(gear, species);
  const { rig, root } = walker.hero;
  const length = (blade * readSpecies(species).heightCm.usual) / 180;
  const struck = { blade: Infinity, head: 0, step: 0, crown: Infinity, contact: Infinity, peakAt: 0, fall: 0 };
  let [time, most] = [0, 0];
  let before: Vector3 | null = null;
  aimAt(walker, gap, { radius, onFrame: () => {
    time += 1 / 60;
    if (struck.contact === Infinity) return;
    struck.head = Math.max(struck.head, walker.find("head").z);
    struck.step = Math.max(struck.step, root.position.z);
    struck.crown = Math.min(struck.crown, walker.find("head").y);
    const grip = rig.readMatrix("hand_r", new Matrix4()).multiply(findGrip(rig, "r"));
    const fist = root.worldToLocal(walker.find(gear.off ? "hand_l" : "hand_r"));
    const [hilt, tip] = gear.main ? [new Vector3(), new Vector3(0, length, 0)].map((end) => end.applyMatrix4(grip)) : [fist, fist.clone()];
    const effort = gear.main ? (before ? tip.distanceTo(before) : 0) : fist.z;
    if (time < 1 && effort > most) [most, struck.peakAt] = [effort, time];
    if (before && Math.abs(time - struck.contact) <= 1 / 120) struck.fall = (before.y - tip.y) * 60;
    before = tip;
    if (Math.abs(time - struck.contact) > 0.04) return;
    for (let share = 0; share <= 1; share += 0.1) {
      const { x, y, z } = root.localToWorld(hilt.clone().lerp(tip, share));
      struck.blade = Math.min(struck.blade, Math.hypot(x, y - Math.max(0.1, Math.min(1.5, y)), z - gap) - (gear.main ? 0 : length));
    }
  } });
  walker.go([{ pose: "armed", seconds: 1 }]);
  time = 0;
  struck.contact = walker.hero.play(act);
  walker.go([{ seconds: 1.4 }]);
  return struck;
}

describe("удар дістає до сусіда, а голова не заходить у нього", () => {
  const BODY = 0.4 * 0.4 + 0.035;
  it.each(STRIKES)("%s торкається тулуба на сусідній клітинці", async (...weapon) => {
    for (const species of ["human", "halfling", "dwarf"] as const) {
      const { blade, head } = await strike(weapon, { species });
      expect(blade, `${species}: лезо до осі цілі`).toBeLessThan(BODY);
      expect(head, `${species}: голова`).toBeLessThan(1.5 - 0.35);
    }
  });

  it.each(STRIKES)("%s: дотик припадає на сам удар, а не на повернення в стійку", async (...weapon) => {
    const { contact, peakAt, fall } = await strike(weapon);
    expect(Math.abs(contact - peakAt), `дотик ${contact.toFixed(2)}, пік удару ${peakAt.toFixed(2)}`).toBeLessThan(0.16);
    if (findArms(weapon[1]).acts[weapon[2]]?.clips[0] === "chop") expect(fall, "кінчик рубає вниз").toBeGreaterThan(5);
  });

  it.each(STRIKES)("%s: захист від удару встигає початися", async (_, gear, act) => {
    const { hero } = await raiseHero(gear);
    expect(hero.motion.findContact(act)).toBeGreaterThanOrEqual(hero.motion.findContact("block") - 0.001);
  });

  it("стопи летять услід за тілом, і таз не сідає між ними", async () => {
    expect((await strike(FIST)).crown).toBeGreaterThan(1.4);
    expect((await strike(FIST, { species: "halfling" })).crown).toBeGreaterThan(0.8);
  });

  it("до товстішого ворога герой ступає менше", async () => {
    const [human, giant] = [await strike(DAGGER, { gap: 2 }), await strike(DAGGER, { gap: 2, radius: 1.5 })];
    expect(human.step - giant.step).toBeCloseTo(1.1 * 0.4, 1);
    expect(giant.blade).toBeLessThan(1.5 * 0.4 + 0.03);
  });
});

const CLUBS: [string, HeroGear, string][] = [
  ["кулак чи рукавиця", { main: null, off: null }, "cross"],
  ["булава", { main: "mace", off: null }, "chop"],
  ["молот", { main: "hammer", off: null }, "chop"],
  ["булава зі щитом", { main: "mace", off: "shield" }, "chop"],
  ["дві булави", { main: "mace", off: "mace" }, "twinSlash"],
  ["щит без зброї", { main: null, off: "shield" }, "bash"],
  ["посох", { main: "staff", off: null }, "staffStrike"],
  ["спис", { main: "spear", off: null }, "thrust"],
];

describe("findArms: чим саме бʼє дробильний удар", () => {
  it.each(CLUBS)("%s", (_, gear, clip) => {
    const { bash } = findArms(gear).acts;
    expect(bash?.clips).toEqual([clip]);
    expect(bash?.armed, "річ у руках, а не за спиною").toBe(true);
    expect(bash?.reach).toBeGreaterThan(0.5);
  });

  it("довша зброя дістає далі, тож герой ступає менше", () => {
    const [fist, dagger, mace, sword] = ([null, "dagger", "mace", "sword"] as const).map((main) => findArms({ main, off: null }).acts.chop?.reach ?? 0);
    expect(fist).toBeLessThan(dagger);
    expect(dagger).toBeLessThan(mace);
    expect(mace).toBeLessThan(sword);
  });

  it("щит у лівій руці не заважає бити зброєю і лишає захист", () => {
    const { acts } = findArms({ main: "mace", off: "shield" });
    expect(acts.block?.clips).toEqual(["shieldBlock"]);
    expect(acts.slash?.clips).toEqual(ACTS.slash.clips);
  });
});

it("другий удар, розпочатий ще у випаді, не відкидає героя назад", async () => {
  const walker = await raiseHero({ main: "sword", off: null });
  aimAt(walker, 3);
  walker.go([{ pose: "armed", seconds: 1 }, { act: "slash", seconds: 1.4 }]);
  const start = walker.hero.root.position.z;
  let [before, fastest, nearest] = [walker.hero.root.position.clone(), 0, start];
  for (let frame = 0; frame < 90; frame += 1) {
    walker.go([{ act: frame ? undefined : "slash", seconds: 1 / 120 }]);
    fastest = Math.max(fastest, walker.hero.root.position.distanceTo(before) * 60);
    before = walker.hero.root.position.clone();
    if (frame < 40) nearest = Math.min(nearest, before.z);
  }
  expect(fastest).toBeLessThan(4.1);
  expect(start - nearest).toBeLessThan(0.02);
});

it.each([["стоїть", 0], ["біжить за ціллю", 3.6]] as const)("%s: після трьох ударів поспіль у різні боки герой там, де його тримає сервер", async (_, speed) => {
  const walker = await raiseHero({ main: "sword", off: null });
  aimAt(walker, 3);
  walker.go([{ pose: "armed", seconds: 1 }]);
  let farthest = 0;
  for (const yaw of [0, 0.9, 2.2]) {
    walker.go([{ act: "slash", yaw, speed, seconds: 0.9 }]);
    farthest = Math.max(farthest, walker.hero.root.position.distanceTo(walker.spot));
  }
  walker.go([{ seconds: 2 }]);
  expect(farthest).toBeGreaterThan(0.3);
  expect(walker.hero.root.position.distanceTo(walker.spot)).toBeLessThan(0.05);
});

it("політ, плавання, лазіння і стрибок відривають від землі й вертають на неї", async () => {
  for (const way of ["fly", "swim", "climb", "jump"] as const) {
    const walker = await raiseHero();
    const walked = walker.go([{ way, rise: way === "climb" ? 1.8 : 0, speed: way === "climb" ? 0 : 2, seconds: 1 }, { seconds: 1.5 }]);
    expect(walked.jump, `${way} ${walked.jumped}`).toBeLessThan(18);
    expect(walker.find("ball_l").y - flat(0, 0, 0)).toBeLessThan(0.06);
  }
});

describe("у глибокій воді", () => {
  /// Метрів за кадр у 1/60 с: більше — тіло смикає вгору чи вниз. На березі таз ще й ходить угору-вниз за кроком.
  const LARGEST_RISE = { water: 0.02, shore: 0.03 };
  it.each(["human", "dwarf", "halfling"] as const)("%s тримає голову над поверхнею, лягає й випростується без ривка й не ставить ніг на дно, хоч воно й поруч", async (species) => {
    let floor = 0;
    const walker = await raiseHero(undefined, species, () => floor);
    const line = readSpecies(species).heightCm.usual / 100 * 0.722;
    const readPelvis = () => walker.find("pelvis").y;
    let [last, risen] = [readPelvis(), 0];
    const swim = (speed: number, way: "swim" | "walk" = "swim") => {
      const heads: number[] = [];
      for (let frame = 0; frame < 120; frame += 1) {
        walker.go([{ way, speed, seconds: 1 / 60 }]);
        [last, risen] = [readPelvis(), Math.max(risen, Math.abs(readPelvis() - last))];
        if (frame >= 60) heads.push(walker.find("head").y - line);
      }
      return heads.reduce((sum, height) => sum + height, 0) / heads.length;
    };
    expect(swim(0), "голова над водою").toBeGreaterThan(0.1);
    expect(walker.hero.motion.isHandsBusy).toBe(true);
    expect(swim(2), "голова над водою на ходу").toBeGreaterThan(0);
    expect(walker.find("foot_l").y).toBeGreaterThan(0.25);
    expect(risen, "лягає й випростується").toBeLessThan(LARGEST_RISE.water);
    swim(2);
    swim(2, "walk");
    floor = -0.4;
    swim(2);
    expect(risen, "виходить на берег і знову пливе").toBeLessThan(LARGEST_RISE.shore);
  });

  it.each(["staff", "spear", "greatsword"] as const)("%s у воді за спиною, на березі знову в руці, без ривка рук", async (main) => {
    const walker = await raiseHero({ ...DEFAULT_APPEARANCE.slots, main, off: null });
    const { hero } = walker;
    const measureReach = () => hero.rig.findSpot("hand_r").distanceTo(new Vector3().setFromMatrixPosition(hero.root.getObjectByName(main)!.matrix));
    walker.go([{ pose: "armed", speed: 1.6, seconds: 1.5 }]);
    const held = measureReach();
    const start = walker.go([{ way: "swim", speed: 1.6, seconds: 0.2 }]);
    expect(measureReach(), "рука ще не дотяглася за спину").toBeLessThan(held + 0.1);
    const entry = walker.go([{ way: "swim", speed: 1.6, seconds: 0.8 }]);
    expect(measureReach()).toBeGreaterThan(held + 0.2);
    const exit = walker.go([{ way: "walk", speed: 1.6, seconds: 1 }]);
    for (const { jump, jumped } of [start, entry, exit]) expect(jump, jumped).toBeLessThan(LARGEST_JUMP);
    expect(measureReach()).toBeCloseTo(held, 1);
  });

  it.each(["human", "dwarf", "halfling"] as const)("%s у русі лежить на воді, на місці стоїть, а між ними — чотири десяті секунди", async (species) => {
    const walker = await raiseHero(undefined, species);
    const line = readSpecies(species).heightCm.usual / 100 * 0.722, leg = walker.hero.rig.findRest("pelvis").y;
    const findLean = () => {
      const [pelvis, neck] = [walker.find("pelvis"), walker.find("neck_01")];
      return (Math.atan2(Math.hypot(neck.x - pelvis.x, neck.z - pelvis.z), neck.y - pelvis.y) * 180) / Math.PI;
    };
    walker.go([{ way: "swim", seconds: 1 }]);
    expect(findLean()).toBeLessThan(12);
    walker.go([{ way: "swim", speed: 1.6, seconds: 0.4 }]);
    for (let frame = 0; frame < 90; frame += 1) {
      expect(findLean(), `кадр ${frame}`).toBeGreaterThan(55);
      expect(findLean(), `кадр ${frame}`).toBeLessThan(70);
      expect(walker.find("head").y, "голова над водою").toBeGreaterThan(line);
      expect(line - Math.min(walker.find("foot_l").y, walker.find("foot_r").y), "стопи біля поверхні").toBeLessThan(leg * 0.65);
      walker.go([{ way: "swim", speed: 1.6, seconds: 1 / 60 }]);
    }
    walker.go([{ way: "swim", seconds: 0.4 }]);
    expect(findLean(), "спинився").toBeLessThan(15);
  });

  it.each([1.6, 3])("на швидкості %s м/с ні голова, ні кисті не заходять у стіну, під якою кінчається шлях чи поворот", async (pace) => {
    const walker = await raiseHero();
    const [length, spot, heading] = [4, new Vector3(), new Vector3()];
    const walk = new Walk({ points: [[0, 0, 0], [0, 0, length * 1000], [length * 1000, 0, length * 1000]], durationMs: (length * 2 * 1000) / pace, ageMs: 0, mode: "swim" });
    walker.go([{ way: "swim", seconds: 0.5 }]);
    let longest = 0;
    while (walk.step(1 / 60, spot, heading) && spot.x === 0) {
      walker.go([{ way: "swim", speed: walk.swimSpeed, seconds: 1 / 60 }]);
      const reach = Math.max(...["head", "hand_l", "hand_r"].map((bone) => walker.find(bone).z - walker.spot.z));
      longest = Math.max(longest, reach);
      expect(spot.z + reach, `до стіни ${(length - spot.z).toFixed(2)} м`).toBeLessThan(length + findActorBody("MEDIUM").radius / 1000);
    }
    expect(longest, "на прямій лежить").toBeGreaterThan(0.5);
  });
});

it("блок щитом зустрічає удар на 0,3 с: кисть перед грудьми саме тоді, а потім вертається в стійку", async () => {
  const walker = await raiseHero({ main: "sword", off: "shield" });
  walker.go([{ pose: "armed", seconds: 1.5 }]);
  const readHand = () => walker.find("hand_l").sub(walker.find("spine_03"));
  const guard = readHand();
  const contact = walker.hero.play("block");
  expect(contact).toBeCloseTo(0.3, 2);
  walker.go([{ seconds: contact }]);
  const block = readHand();
  expect(block.y - guard.y).toBeGreaterThan(0.04);
  expect(Math.abs(block.x)).toBeLessThan(Math.abs(guard.x) - 0.07);
  walker.go([{ seconds: 1.2 }]);
  expect(readHand().distanceTo(guard)).toBeLessThan(0.03);
});

describe("друга рука тримає держак", () => {
  it.each(["greatsword", "spear", "staff"] as const)("%s", async (main) => {
    const walker = await raiseHero({ main, off: null });
    const spread = () => walker.find("hand_l").distanceTo(walker.find("hand_r"));
    walker.go([{ pose: "armed", seconds: 2 }]);
    const held = spread();
    expect(held).toBeLessThan(0.75);
    walker.go([{ speed: 2, seconds: 1 }]);
    expect(Math.abs(spread() - held)).toBeLessThan(0.05);
  });
});

it("дія повертає мить влучання: лук чекає натягу, та не довше за терпіння після кубиків", async () => {
  const { hero } = await raiseHero({ main: "bow", off: null });
  expect(hero.play("shoot")).toBeCloseTo(0.38, 2);
});

it("дійшовши, не завмирає посеред кроку, а за третину секунди стоїть рівно", async () => {
  const walker = await raiseHero();
  const findLean = () => {
    const [pelvis, neck] = [walker.find("pelvis"), walker.find("neck_01")];
    return (Math.atan2(Math.hypot(neck.x - pelvis.x, neck.z - pelvis.z), neck.y - pelvis.y) * 180) / Math.PI;
  };
  for (let stop = 0; stop < 6; stop += 1) {
    walker.go([{ speed: 3.6, seconds: 1 + stop * 0.1 }]);
    expect(findLean()).toBeGreaterThan(10);
    walker.go([{ seconds: 0.35 }]);
    expect(findLean(), `зупинка ${stop}`).toBeLessThan(5);
  }
});

it.each(["rest", "armed"] as const)("%s: гальмуючи, махова стопа летить над землею, а не волочиться", async (pose) => {
  const LOW = 0.02;
  for (const seconds of [1.2, 1.3]) {
    const walker = await raiseHero();
    const sole = walker.hero.rig.findRest("ball_l").y;
    walker.go([{ pose, seconds: 1.5 }, { speed: 3.6, seconds }]);
    for (const bone of ["ball_l", "ball_r"]) {
      let [before, dragged] = [walker.find(bone), 0];
      for (let frame = 0; frame < 30; frame += 1) {
        walker.go([{ seconds: 1 / 120 }]);
        const now = walker.find(bone);
        dragged = Math.max(now.y, before.y) - sole < LOW ? dragged + now.distanceTo(before) : 0;
        expect(dragged, `${bone}, біг ${seconds} с, кадр ${frame}`).toBeLessThan(LARGEST_SLIP);
        before = now;
      }
      walker.go([{ seconds: 0.5 }, { speed: 3.6, seconds }]);
    }
  }
});

/// Не межа приймання: за нею таз після +100 мс ходить не більше ніж на 5 см, а стопа не висить понад 2 см. Крутий проліт дає або одне, або друге.
describe("зупинка посеред прольоту, критерій НЕ виконано: тримаємо досягнуте", () => {
  /// Скільки таз ще підніметься, доки герой стане рівно, і як далеко стопи від своїх сходинок.
  const stopOnFlight = async (rise: number, look: (run: number, frame: number, sunk: number, feet: number[]) => void) => {
    const flight = (_x: number, _y: number, z: number) => Math.ceil(z / 0.25) * rise;
    const walker = await raiseHero(undefined, undefined, flight);
    const sole = walker.hero.rig.findRest("ball_l").y;
    const findOffset = (bone: string) => { const { x, y, z } = walker.find(bone); return y - flight(x, y, z) - sole; };
    for (let run = 0; run < 8; run += 1) {
      walker.go([{ speed: 3.6, seconds: 1 + run * 0.05 }]);
      const frames = Array.from({ length: 60 }, () => {
        walker.go([{ seconds: 1 / 120 }]);
        return { pelvis: walker.find("pelvis").y, feet: ["ball_l", "ball_r"].map(findOffset) };
      });
      frames.forEach(({ pelvis, feet }, frame) => look(run, frame, frames[59].pelvis - pelvis, feet));
    }
  };
  const [QUARTER_SECOND, SETTLED] = [15, 55];

  it("угору: таз сідає не глибше за 15 см, а від +100 мс — за 8 см", async () => {
    await stopOnFlight(0.182, (run, frame, sunk) => expect(sunk, `зупинка ${run}, кадр ${frame}`).toBeLessThan(frame < 6 ? 0.15 : 0.08));
  });

  it.each([["угору", 0.182], ["униз", -0.182]] as const)("%s: за секунду обидві стопи стоять кожна на своїй сходинці", async (_, rise) => {
    await stopOnFlight(rise, (run, frame, _sunk, feet) => {
      if (frame > SETTLED) for (const offset of feet) expect(Math.abs(offset), `зупинка ${run}`).toBeLessThan(0.02);
      if (frame === QUARTER_SECOND && rise < 0) expect(Math.min(...feet.map(Math.abs)), `зупинка ${run}`).toBeLessThan(0.02);
    });
  });
});

describe("на схилі, крутішому за межу ходи, герой лізе", () => {
  const [FROM, PACE, FRAME, STEEPEST_WALK, STEP_LENGTH] = [1, 1.8, 1 / 60, 1.05, 0.5];
  const findTan = (degrees: number) => Math.tan((degrees * Math.PI) / 180);
  /// По метру вперед на кожен ухил, до й після — рівне. Як і в сцені, крутий схил опорою не вважають, доки не спитають і про нього.
  const layRoute = (slopes: readonly number[], side: number) => {
    const height = (z: number) => side * slopes.reduce((sum, slope, at) => sum + findTan(slope) * Math.min(1, Math.max(0, z - FROM - at)), 0);
    const findSlope = (z: number) => slopes[Math.floor(z - FROM)] ?? 0;
    const ground = (_x: number, y: number, z: number, hasSteep = false) => ((findTan(findSlope(z)) > STEEPEST_WALK && !hasSteep) || Math.abs(height(z) - y) > 0.6 ? y : height(z));
    const steps = Array.from({ length: 60 }, () => ({ way: "climb" as const, speed: 0, rise: 0, seconds: FRAME, slope: 0 }));
    for (let z = 0; z < FROM + slopes.length + 1;) {
      const slope = findSlope(z), speed = PACE * Math.cos(Math.atan(findTan(slope))), next = z + speed * FRAME;
      steps.push({ way: "climb", speed, rise: (height(next) - height(z)) / FRAME, seconds: FRAME, slope });
      z = next;
    }
    return { ground, steps };
  };

  it.each([
    ["вгору 52°", [52, 52], 1, 0.05], ["униз 52°", [52, 52], -1, 0.05], ["вгору 40-52-40°", [40, 52, 40], 1, 0.05], ["униз 40-52-40°", [40, 52, 40], -1, 0.09],
    ["вгору 40-47-40°", [40, 47, 40], 1, 0.05], ["вгору 30-57-30°", [30, 57, 30], 1, 0.05], ["вгору 46°", [46, 46], 1, 0.05],
  ] as const)("%s: лізе лише там, де крутіше за 46,4°, без ривка на переході", async (_, slopes, side, largestSink) => {
    const { ground, steps } = layRoute(slopes, side);
    const walked = (await raiseHero(undefined, undefined, ground)).go(steps);
    expect(walked.slip).toBeLessThan(LARGEST_SLIP);
    expect(walked.jump, walked.jumped).toBeLessThan(LARGEST_STAIR_JUMP);

    const walker = await raiseHero(undefined, undefined, ground);
    const findPelvis = () => walker.find("pelvis").y - walker.spot.y;
    const climbed = steps.map((step) => {
      const before = findPelvis();
      walker.go([step]);
      expect(Math.abs(findPelvis() - before), `z=${walker.spot.z.toFixed(2)}`).toBeLessThan(largestSink);
      return { isSteep: findTan(step.slope) > STEEPEST_WALK, isClimbing: walker.hero.motion.isHandsBusy, z: walker.spot.z };
    });
    expect(climbed.filter(({ isSteep, isClimbing }) => isSteep && !isClimbing).length, "кадрів ходи на крутому").toBeLessThan(5);
    const steep = climbed.filter(({ isSteep }) => isSteep);
    const farthest = Math.max(0, ...climbed.filter(({ isClimbing }) => isClimbing).map(({ z }) => Math.min(...steep.map((other) => Math.abs(other.z - z)))));
    expect(farthest, "лізе далі ніж за крок від крутого").toBeLessThan(STEP_LENGTH);
  });

  /// Рівне — схил — рівне, перепад 4 м; веде справжній Walk, тож донизу герой іде спиною вперед.
  const listClimbFrames = async (degrees: number, isUp: boolean, species: "human" | "halfling") => {
    const [top, start] = [4, 1.5], run = top / findTan(degrees);
    const surface = (z: number) => top - findTan(degrees) * Math.min(run, Math.max(0, z - start));
    const ground = (_x: number, y: number, z: number, hasSteep = false) => ((z > start && z < start + run && !hasSteep) || Math.abs(surface(z) - y) > 0.6 ? y : surface(z));
    const route: [number, number, number][] = [[0, top * 1000, 0], [0, top * 1000, start * 1000], [0, 0, (start + run) * 1000], [0, 0, (start + run + 2) * 1000]];
    const points = isUp ? route.reverse() : route, seconds = (start + 2 + Math.hypot(top, run)) / 1.2;
    const walk = new Walk({ points, durationMs: seconds * 1000, ageMs: 0, mode: "climb" });
    const walker = await raiseHero(undefined, species, ground), { hero, spot } = walker, heading = new Vector3();
    const sole = hero.rig.findRest("ball_l").y;
    let [yaw, isWalking] = [isUp ? Math.PI : 0, true];
    spot.set(points[0][0], points[0][1], points[0][2]).multiplyScalar(0.001);
    hero.motion.jumpTo();
    return Array.from({ length: Math.ceil((seconds + 1) / FRAME) }, () => {
      if (isWalking) isWalking = walk.step(FRAME, spot, heading);
      const goal = Math.atan2(heading.x, heading.z);
      if (isWalking && heading.lengthSq() > 0) yaw += Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw)) * (1 - Math.exp(-FRAME * 9));
      hero.update({ spot: spot.clone(), yaw, speed: isWalking ? walk.speed : 0, lookAt: null, way: "climb" }, new Vector3(), FRAME);
      hero.root.updateMatrixWorld(true);
      const measureGap = ({ y, z }: Vector3) => y - surface(z);
      const feet = ["l", "r"].map((side) => {
        const ball = walker.find(`ball_${side}`), turn = new Quaternion().multiplyQuaternions(hero.root.quaternion, hero.rig.findTurn(`ball_${side}`));
        return [ball, new Vector3(0, 0, 0.07).applyQuaternion(turn).add(ball)];
      });
      const heel = Math.min(...["l", "r"].map((side) => measureGap(new Vector3(0, 0, -0.2 * hero.rig.leg).applyQuaternion(hero.rig.findTurn(`foot_${side}`)).applyQuaternion(hero.root.quaternion).add(walker.find(`ball_${side}`))))) - sole;
      const body = Math.min(...["calf_l", "calf_r", "hand_l", "hand_r", "pelvis", "spine_03", "head"].map((bone) => measureGap(walker.find(bone))));
      const hand = Math.min(...["hand_l", "hand_r"].map((bone) => measureGap(walker.find(bone)))) * Math.cos((degrees * Math.PI) / 180);
      return { z: spot.z, feet, heel, body, hand, pelvis: walker.find("pelvis").sub(spot), foot: Math.min(...feet.flat().map(measureGap)) - sole, measureGap: (point: Vector3) => Math.abs(measureGap(point) - sole) };
    });
  };

  it.each([
    [47, true, "human"], [47, false, "human"], [53, true, "human"], [53, false, "human"], [60, true, "human"], [60, false, "human"], [48, true, "halfling"], [48, false, "halfling"],
  ] as const)("%s°, вгору — %s, %s: ближча стопа весь час на поверхні й не їде, кисть лягає на камінь, тіло не в схилі, таз без ривка", async (degrees, isUp, species) => {
    const frames = await listClimbFrames(degrees, isUp, species);
    const run = 4 / findTan(degrees), hands = frames.filter(({ z }) => Math.abs(z - 1.5 - run / 2) < run / 4).map(({ hand }) => hand).sort((a, b) => a - b);
    expect(hands[hands.length >> 1], "кисть над схилом").toBeLessThan(0.06);
    let support = { point: -1, slip: 0 };
    frames.forEach(({ z, foot, heel, body, pelvis, feet, measureGap }, at) => {
      expect(Math.abs(foot), `стопа, z=${z.toFixed(2)}`).toBeLessThan(0.08);
      expect(heel, `пʼята, z=${z.toFixed(2)}`).toBeGreaterThan(-0.05);
      expect(body, `тіло, z=${z.toFixed(2)}`).toBeGreaterThan(0);
      const before = frames[Math.max(0, at - 1)];
      expect(pelvis.distanceTo(before.pelvis), `таз, z=${z.toFixed(2)}`).toBeLessThan(0.05);
      const [stillest] = feet.flat().flatMap((point, order) => {
        const last = before.feet.flat()[order];
        return measureGap(point) < 0.004 && before.measureGap(last) < 0.004 ? [{ point: order, slip: point.distanceTo(last) }] : [];
      }).sort((one, other) => one.slip - other.slip);
      support = stillest ? { point: stillest.point, slip: stillest.slip + (stillest.point >> 1 === support.point >> 1 ? support.slip : 0) } : { point: -1, slip: 0 };
      expect(support.slip, `опора їде, z=${z.toFixed(2)}`).toBeLessThan(LARGEST_SLIP);
    });
  });

  it.each([0, 0.4, 0.8, 1.2])("заходить у глибоку воду зі зброєю в руці: поки ховає її, голова над водою (фаза %s с)", async (phase) => {
    const walker = await raiseHero({ ...DEFAULT_APPEARANCE.slots, main: "dagger", off: null }, "human", (_x, y) => y);
    const waterTop = walker.spot.y + 1.75 * 0.722;
    walker.go([{ pose: "armed", seconds: 1 + phase }, { speed: 1.6, seconds: 0.5 }]);
    walker.hero.hold("rest");
    for (let frame = 0; frame < 90; frame += 1) {
      walker.go([{ way: "swim", speed: 1.6, seconds: FRAME }]);
      expect(walker.find("head").y - waterTop, `кадр ${frame}`).toBeGreaterThan(0.08);
    }
  });

  it("кадр без часу серед лазіння не міняє пози", async () => {
    const { ground, steps } = layRoute([52, 52], 1);
    const walker = await raiseHero(undefined, undefined, ground), bones = ["pelvis", "thigh_l", "thigh_r", "calf_l", "calf_r", "foot_l", "foot_r"];
    for (const step of steps) {
      walker.go([step]);
      const before = bones.map((bone) => walker.hero.rig.findSpot(bone).clone());
      walker.hero.update({ spot: walker.spot.clone(), yaw: 0, speed: Math.max(step.speed, Math.abs(step.rise)), lookAt: null, way: step.way }, new Vector3(), 0);
      bones.forEach((bone, at) => expect(walker.hero.rig.findSpot(bone).distanceTo(before[at]), `${bone}, z=${walker.spot.z.toFixed(2)}`).toBeLessThan(0.005));
    }
  });

  it("униз герой перебирає руками й ногами у зворотному порядку", async () => {
    const climb = async (side: number) => {
      const walker = await raiseHero(undefined, undefined, (_x, y) => y);
      const move = { way: "climb", rise: side * PACE, seconds: FRAME } as const;
      walker.go([{ ...move, seconds: 2 }]);
      const poses = Array.from({ length: 120 }, () => {
        walker.go([move]);
        return ["hand_l", "hand_r", "foot_l", "foot_r"].flatMap((bone) => walker.find(bone).sub(walker.spot).toArray());
      });
      return poses.slice(1).map((pose, at) => ({ pose, shift: pose.map((value, axis) => value - poses[at][axis]) }));
    };
    const [up, down] = [await climb(1), await climb(-1)];
    const reversed = down.filter(({ pose, shift }) => {
      const measureGap = (other: readonly number[]) => Math.hypot(...other.map((value, axis) => value - pose[axis]));
      const alike = up.reduce((best, one) => (measureGap(one.pose) < measureGap(best.pose) ? one : best));
      return alike.shift.reduce((sum, value, axis) => sum + value * shift[axis], 0) < 0;
    });
    expect(reversed.length / down.length).toBeGreaterThan(0.7);
  });

  it("сходами шлях лазіння лишається ходою", async () => {
    const walker = await raiseHero(undefined, undefined, stairs);
    for (let frame = 0; frame < 90; frame += 1) {
      const { x, y, z } = walker.spot, next = stairs(x, y, z + PACE * FRAME);
      walker.go([{ way: "climb", speed: PACE, rise: (next - y) / FRAME, seconds: FRAME }]);
      expect(walker.hero.motion.isHandsBusy, `z=${z.toFixed(2)}`).toBe(false);
    }
  });
});
describe("угору схилом", () => {
  it.each([["halfElf", 20], ["halfElf", 30], ["dwarf", 30]] as const)("%s, %i°: опорна стопа стоїть на землі, а з рівного на схил і назад герой переходить без ривка", async (species, degrees) => {
    const [FROM, UNTIL, END] = [2, 7, 9];
    const ramp = (_x: number, _y: number, z: number) => (Math.min(UNTIL, Math.max(FROM, z)) - FROM) * Math.tan((degrees * Math.PI) / 180);
    /// Біг і на рівному гне стопу різкіше за ходу, схил не має додавати.
    for (const [speed, largestJump] of [[1.4, LARGEST_JUMP], [3.6, 24]] as const) {
      const walker = await raiseHero(undefined, species, ramp);
      const sole = walker.hero.rig.findRest("ball_l").y;
      const { feet } = (walker.hero.motion as never as { planter: { feet: { side: string; lock: unknown; stepSeconds: number }[] } }).planter;
      const held = [0, 0];
      let height = walker.find("pelvis").y, pace = 0;
      while (walker.spot.z < END) {
        const { jump, jumped } = walker.go([{ speed, seconds: 1 / 120 }]);
        expect(jump, `${speed} м/с, ${jumped}, z ${walker.spot.z.toFixed(2)}`).toBeLessThan(largestJump);
        const high = walker.find("pelvis").y;
        if (walker.spot.z > 1) expect(Math.abs(high - height - pace), `${speed} м/с, таз, z ${walker.spot.z.toFixed(2)}`).toBeLessThan(0.045);
        [pace, height] = [high - height, high];
        feet.forEach(({ side, lock, stepSeconds }, at) => {
          held[at] = lock && !stepSeconds ? held[at] + 1 : 0;
          const { x, y, z } = walker.find(`ball_${side}`);
          if (held[at] > 8) expect(y - ramp(x, y, z) - sole, `${speed} м/с, стопа ${side}, z ${z.toFixed(2)}`).toBeLessThan(0.04);
        });
      }
    }
  });
});


describe("опорна стопа на похилому", () => {
  const listStances = async (species: "human" | "dragonborn" | "halfling", ground: typeof flat, [from, until]: readonly [number, number]) => {
    const walker = await raiseHero(undefined, species, ground), { rig, motion, root } = walker.hero;
    const sole = rig.findRest("ball_l").y, { feet } = (motion as never as { planter: { feet: { side: string; lock: unknown }[] } }).planter;
    const stances: { hover: number; heel: number; isRear: boolean }[] = [];
    while (walker.spot.z < until) {
      walker.go([{ speed: 1.4, seconds: 1 / 120 }]);
      if (walker.spot.z < from) continue;
      for (const { side, lock } of feet) {
        if (!lock) continue;
        const ball = walker.find(`ball_${side}`);
        const heel = new Vector3(0, 0, -0.2 * rig.leg).applyQuaternion(rig.findTurn(`foot_${side}`)).applyQuaternion(root.quaternion).add(ball);
        stances.push({ hover: ball.y - sole - ground(ball.x, ball.y, ball.z), heel: heel.y - sole - ground(heel.x, heel.y, heel.z), isRear: ball.z < walker.spot.z - 0.1 });
      }
    }
    return stances;
  };

  it.each(["human", "dragonborn", "halfling"] as const)("%s сходить схилом 30°: пʼята не тоне в землі", async (species) => {
    const slope = (_x: number, _y: number, z: number) => (2 - Math.min(9, Math.max(2, z))) * Math.tan(Math.PI / 6);
    expect(Math.min(...(await listStances(species, slope, [3, 8.5])).map(({ heel }) => heel))).toBeGreaterThan(-0.05);
  });

  it.each(["human", "dragonborn", "halfling"] as const)("%s іде сходами вгору: задня стопа стоїть на сходинці, а не висить над нею", async (species) => {
    const long = (_x: number, _y: number, z: number) => Math.min(20, Math.max(0, Math.floor((z - 1) / 0.3) + 1)) * 0.17;
    const hovers = (await listStances(species, long, [1.6, 6.5])).filter(({ isRear }) => isRear).map(({ hover }) => hover).sort((a, b) => a - b);
    expect(hovers[hovers.length >> 1]).toBeLessThan(0.035);
  });

  it.each([["human", 1.4], ["human", 3.6], ["dwarf", 1.4], ["dwarf", 3.6]] as const)("%s, %s м/с сходами вгору: задня стопа не стає сторч", async (species, speed) => {
    const long = (_x: number, _y: number, z: number) => Math.max(0, Math.floor((z - 1) / 0.3) + 1) * 0.17;
    const walker = await raiseHero(undefined, species, long), rises: number[] = [];
    while (walker.spot.z < 6) {
      walker.go([{ speed, seconds: 1 / 60 }]);
      for (const side of ["l", "r"]) {
        const heel = new Vector3(0, 0, -1).applyQuaternion(walker.hero.rig.findTurn(`foot_${side}`));
        if (walker.spot.z > 2) rises.push((Math.atan2(heel.y, -heel.z) * 180) / Math.PI);
      }
    }
    expect(Math.max(...rises)).toBeLessThan(70);
  });

  const descend = (_x: number, _y: number, z: number) => -Math.max(0, Math.floor((z - 1) / 0.3) + 1) * 0.17;
  it.each(["human", "dragonborn", "halfling"] as const)("%s іде сходами вниз: пʼята не заходить у горішню сходинку", async (species) => {
    const heels = (await listStances(species, descend, [2.2, 6.5])).map(({ heel }) => heel);
    expect(heels.filter((heel) => heel < -0.05).length / heels.length).toBeLessThan(0.1);
  });

  it.each(["human", "dragonborn", "halfling"] as const)("%s спиняється на сходах обличчям униз: обидві пʼяти на сходинці", async (species) => {
    for (const seconds of [2.27, 2.41, 2.55]) {
      const walker = await raiseHero(undefined, species, descend), { rig, root } = walker.hero;
      walker.go([{ speed: 1.4, seconds }, { seconds: 2.5 }]);
      for (const side of ["l", "r"]) {
        const heel = new Vector3(0, 0, -0.2 * rig.leg).applyQuaternion(rig.findTurn(`foot_${side}`)).applyQuaternion(root.quaternion).add(walker.find(`ball_${side}`));
        expect(heel.y - rig.findRest("ball_l").y - descend(heel.x, heel.y, heel.z), `${side}, ${seconds} с`).toBeGreaterThan(-0.05);
      }
    }
  });
});
