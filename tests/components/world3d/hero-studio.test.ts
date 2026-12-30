import { Object3D, PerspectiveCamera, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { HeroStudio, STUDIO_SHOTS } from "@/components/games/world3d/hero/hero-studio";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";

const look = vi.hoisted(() => vi.fn());
const built = vi.hoisted(() => [] as { dispose: ReturnType<typeof vi.fn> }[]);
const slices = vi.hoisted(() => ({ left: 0 }));

vi.mock("@/components/games/world3d/hero/studio-stage", () => ({
  StudioStage: class { scene = { add: () => undefined }; camera = new PerspectiveCamera(); look = look; render = () => undefined; dispose = () => undefined; },
}));
vi.mock("@/components/games/world3d/hero/hero-kit", () => ({
  HeroKit: class { keepSharp = () => undefined; load = async () => ({}); loadActs = async () => undefined; dispose = () => undefined; },
}));
vi.mock("@/components/games/world3d/hero/look-from-recipe", () => ({ buildLookFromRecipe: () => ({ head: "human" }) }));
vi.mock("@/components/games/world3d/hero/tailored-hero", () => ({
  listParts: () => ({}),
  TailoredHero: class {
    root = new Object3D();
    rig = { findSpot: () => new Vector3(), findRest: () => new Vector3() };
    dispose = vi.fn();
    setDetail = () => slices.left-- > 0;
    hold = () => undefined;
    update = () => undefined;
    constructor() { built.push(this); }
  },
}));

const tall = (heightCm: number): HeroRecipe => ({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, heightCm } });

it("той самий вигляд не перебудовує героя, а намальований попередник живе до першого кадру нового", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const studio = new HeroStudio({} as HTMLCanvasElement, "/figures", "high");
  await studio.show(tall(180));
  await studio.show(tall(180));
  expect(built).toHaveLength(1);
  studio.render(STUDIO_SHOTS.body, 0);
  await studio.show(tall(190));
  await studio.show(tall(200));
  const [drawn, skipped] = built;
  expect(skipped.dispose).toHaveBeenCalled();
  expect(drawn.dispose).not.toHaveBeenCalled();
  studio.render(STUDIO_SHOTS.body, 0);
  expect(drawn.dispose).toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it("новий герой збирається уривками, по одному на кадр", async () => {
  built.length = 0;
  const frames: (() => void)[] = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", (next: () => void) => frames.push(next));
  const studio = new HeroStudio({} as HTMLCanvasElement, "/figures", "high");
  await studio.show(tall(180));
  slices.left = 2;
  let isShown = false;
  const shown = studio.show(tall(190)).then(() => { isShown = true; });
  for (let frame = 0; frame < 2; frame += 1) {
    await new Promise((done) => setTimeout(done));
    expect(isShown).toBe(false);
    frames.shift()!();
  }
  await shown;
  expect(isShown).toBe(true);
  vi.unstubAllGlobals();
});

it("зріст не рухає камеру, що бачить героя цілим, а портрет іде за головою", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const studio = new HeroStudio({} as HTMLCanvasElement, "/figures", "high");
  const frame = async (heightCm: number, shot: keyof typeof STUDIO_SHOTS) => {
    await studio.show(tall(heightCm));
    studio.render(STUDIO_SHOTS[shot], 0);
    const [target, , , distance] = look.mock.lastCall!;
    return { eye: target.y, distance };
  };
  expect(await frame(90, "body")).toEqual(await frame(230, "body"));
  expect((await frame(90, "portrait")).eye).toBeLessThan((await frame(230, "portrait")).eye);
  vi.unstubAllGlobals();
});
