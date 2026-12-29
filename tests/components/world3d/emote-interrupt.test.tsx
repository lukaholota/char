import { DataArrayTexture } from "three";
import { expect, it, vi } from "vitest";
import { EMOTES } from "@/rules/world3d/emotes";
import { flat, raiseHero } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });

const RAPIER = { main: "rapier", off: null } as const;

it("хід перериває кожну емоцію, а на місці вона триває", async () => {
  const walker = await raiseHero(RAPIER, "halfElf", flat);
  for (const { act } of EMOTES) {
    walker.hero.play(act);
    walker.go([{ seconds: 0.3 }]);
    expect(walker.hero.motion.isActing, act).toBe(true);
    walker.go([{ seconds: 0.2, speed: 1.4 }]);
    expect(walker.hero.motion.isActing, act).toBe(false);
    walker.go([{ seconds: 1 }]);
  }
});

it("удар на ходу триває, і після емоції теж", async () => {
  const walker = await raiseHero(RAPIER, "halfElf", flat);
  walker.hero.play("dance");
  walker.go([{ seconds: 0.3 }]);
  walker.hero.play("slash");
  walker.go([{ seconds: 0.2, speed: 1.4 }]);
  expect(walker.hero.motion.isActing).toBe(true);
});
