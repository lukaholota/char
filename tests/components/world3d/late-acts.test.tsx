import { DataArrayTexture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addActClips, findClipSeconds, hasFrames, loadMotionClips, type ClipName } from "@/components/games/world3d/motion/motion-clips";
import { ACTS } from "@/components/games/world3d/motion/hero-acts";
import { flat, raiseHero, readFigure } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

const RAPIER = { main: "rapier", off: null } as const;

describe("рухи дій приходять після першого кадру", () => {
  it("до другого файлу відомі тривалості всіх рухів, а після — і кадри", async () => {
    vi.stubGlobal("fetch", readFigure);
    const motion = await loadMotionClips("/world3d/figures");
    const names = Object.keys(motion.clips) as ClipName[];
    const lengths = names.map((name) => findClipSeconds(motion, name));
    const late = names.filter((name) => !hasFrames(motion, [name]));
    expect(late).toContain("slash");
    expect(late).not.toContain("death");
    await addActClips(motion, "/world3d/figures");
    expect(names.map((name) => findClipSeconds(motion, name))).toEqual(lengths);
    expect(hasFrames(motion, names)).toBe(true);
    const spans = names.map((name) => motion.clips[name]).sort((a, b) => a.at - b.at);
    spans.forEach(({ at, count }, index) => expect(at + count).toBe(spans[index + 1]?.at ?? motion.touches.length));
    expect(motion.turns).toHaveLength(motion.touches.length * motion.bones.length * 4);
  });

  it("удар без кадрів лишає героя у стійці, а мить дотику та сама", async () => {
    const [early, ready] = [await raiseHero(RAPIER, "halfElf", flat, false), await raiseHero(RAPIER)];
    for (const walker of [early, ready]) walker.go([{ pose: "armed", seconds: 1.5 }]);
    const [still, moved] = [early, ready].map((walker) => walker.find("hand_r").clone());
    expect(early.hero.play("slash")).toBeCloseTo(ready.hero.play("slash"), 6);
    for (const walker of [early, ready]) walker.go([{ seconds: 0.4 }]);
    expect(early.hero.motion.isActing).toBe(false);
    expect(early.find("hand_r").distanceTo(still)).toBeLessThan(0.05);
    expect(ready.find("hand_r").distanceTo(moved)).toBeGreaterThan(0.2);
  });

  it("герой, що вже на полі, бʼє, щойно рухи дійшли", async () => {
    const walker = await raiseHero(RAPIER, "halfElf", flat, false);
    walker.go([{ pose: "armed", seconds: 1.5 }]);
    const { motion } = walker.hero.motion as unknown as { motion: Parameters<typeof addActClips>[0] };
    await addActClips(motion, "/world3d/figures");
    walker.hero.play("slash");
    expect(walker.hero.motion.isActing).toBe(true);
  });

  it("падає й підводиться і без другого файлу", async () => {
    const walker = await raiseHero(RAPIER, "halfElf", flat, false);
    walker.hero.play("fall");
    expect(walker.go([{ seconds: 3 }]).high).toBeLessThan(0.9);
    expect(ACTS.rise.clips).toEqual(["standUp"]);
    walker.hero.play("rise");
    expect(walker.go([{ seconds: 3 }]).high).toBeGreaterThan(1.4);
  });
});
