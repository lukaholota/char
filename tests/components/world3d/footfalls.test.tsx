// @vitest-environment jsdom
import { DataArrayTexture, Group, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FigureBearing } from "@/components/games/world3d/actors/actor-figure";
import { LegGait } from "@/components/games/world3d/creatures/leg-gait";
import { FootSteps } from "@/components/games/world3d/sound/world-foley";
import { raiseHero } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

const FRAME = 1 / 60;
const [LIFTED, PLANTED] = [0.025, 0.008];
type Leg = Pick<FigureBearing, "way"> & { speed?: number; yaw?: number };

/// Справжній герой іде кадр за кадром: коли стопа видимо стала на землю й коли пролунав крок.
async function walkAloud() {
  const { hero, ...walker } = await raiseHero().then((doll) => ({ hero: doll.hero, go: (leg: Leg) => doll.go([{ ...leg, seconds: FRAME / 2 }]), find: (bone: string) => doll.find(bone), spot: doll.spot }));
  const root = new Group();
  const actor = { key: "hero:1", spot: walker.spot, walk: null as object | null, person: { isDown: false }, view: { mode: "walk" }, place: { visible: true }, figure: { height: 1.75, root, takeFootfalls: () => hero.motion.takeFootfalls() as number | undefined } };
  let time = 0;
  const [sounds, touches]: [number[], number[]] = [[], []];
  const mixer = { playClip: vi.fn((_name: string, _props: { gain: number }) => void sounds.push(time)) };
  const crew = { hiddenKey: null as string | null, list: () => [actor], find: () => actor };
  const steps = new FootSteps(mixer as never, crew as never, { space: { findSurfaceNear: () => null, findWaterTop: () => null } } as never);
  hero.motion.takeFootfalls();
  steps.update(walker.spot);
  const isUp = [false, false];
  const go = (seconds: number, leg: Leg = {}) => {
    actor.walk = leg.speed ? {} : null;
    const from = [sounds.length, touches.length];
    for (const end = time + seconds - FRAME / 2; time < end; time += FRAME) {
      walker.go(leg);
      ["ball_l", "ball_r"].forEach((bone, foot) => {
        const lift = walker.find(bone).y - hero.rig.findRest(bone).y;
        if (lift > LIFTED) isUp[foot] = true;
        if (!isUp[foot] || lift > PLANTED) return;
        isUp[foot] = false;
        touches.push(time);
      });
      steps.update(walker.spot);
    }
    return { sounds: sounds.slice(from[0]), touches: touches.slice(from[1]) };
  };
  return { go, actor, crew, root, mixer };
}

const listGaps = (times: readonly number[]) => times.slice(1).map((time, at) => time - times[at]);

describe("кроки героя", () => {
  it.each([1.2, 3.6, 7.2])("10 м на %f м/с: один звук на кожен справжній дотик стопи, у ту саму мить", async (speed) => {
    const { go } = await walkAloud();
    const { sounds, touches } = go(10 / speed, { speed });
    if (process.env.MEASURE) console.info(`${speed} м/с, 10 м: дотиків ${touches.length}, звуків ${sounds.length}, було звуків ${Math.floor(10 / (1.75 * 0.42))}`);
    expect(sounds).toHaveLength(touches.length);
    sounds.forEach((time, at) => expect(Math.abs(time - touches[at])).toBeLessThan(0.05));
  });

  it("поворот на ходу не збиває й не здвоює кроків, а зупинка ставить останню стопу один раз", async () => {
    const { go } = await walkAloud();
    const straight = listGaps(go(2, { speed: 3.6 }).sounds);
    const [least, most] = [Math.min(...straight), Math.max(...straight)];
    const turning = [Math.PI / 2, -Math.PI / 2, Math.PI, 0].flatMap((yaw) => go(0.9, { speed: 3.6, yaw }).sounds);
    if (process.env.MEASURE) console.info(`поворот: між кроками рівно ${least.toFixed(2)}–${most.toFixed(2)} с, у поворотах ${Math.min(...listGaps(turning)).toFixed(2)}–${Math.max(...listGaps(turning)).toFixed(2)} с`);
    for (const gap of listGaps(turning)) {
      expect(gap).toBeGreaterThan(least - 0.04);
      expect(gap).toBeLessThan(most + 0.04);
    }
    expect(go(2).sounds.length).toBeLessThanOrEqual(1);
    expect(go(2).sounds).toHaveLength(0);
  });

  it("гучність щоразу трохи інша", async () => {
    const { go, mixer } = await walkAloud();
    go(3, { speed: 3.6 });
    const gains = mixer.playClip.mock.calls.map(([, { gain }]) => gain);
    expect(new Set(gains).size).toBe(gains.length);
    expect(Math.max(...gains) / Math.min(...gains)).toBeLessThan(1.4);
  });

  it("очима героя, де його фігури не видно, звуків стільки ж, скільки він зробив би кроків", async () => {
    const { go, crew, root } = await walkAloud();
    crew.hiddenKey = "hero:1";
    root.visible = false;
    const { sounds, touches } = go(20 / 3.6, { speed: 3.6 });
    expect(Math.abs(sounds.length - touches.length)).toBeLessThanOrEqual(1);
  });
});

it.each([[2, 3.6], [4, 1.2], [4, 3.6], [8, 2]])("істота на %d лапах, %f м/с: рахує кожну лапу, що стала", (count, speed) => {
  const homes = Array.from({ length: count }, (_, at) => new Vector3(at % 2 ? -0.3 : 0.3, 0, 0.5 - Math.floor(at / 2) / Math.max(1, count / 2 - 1)));
  const gait = new LegGait(homes, 0.9, () => 0);
  const stand = { spot: new Vector3(), yaw: 0 };
  let [landed, told] = [0, 0];
  for (let time = 0; time < 4; time += FRAME) {
    const wasUp = gait.feet.map(({ swing }) => swing >= 0);
    stand.spot.z += speed * FRAME;
    gait.step(stand, FRAME);
    landed += gait.feet.filter(({ swing }, at) => wasUp[at] && swing < 0).length;
    told += gait.takeFootfalls();
  }
  expect(landed).toBeGreaterThan(8);
  expect(told).toBeGreaterThanOrEqual(landed);
  expect(told).toBeLessThanOrEqual(landed + 1);
});
