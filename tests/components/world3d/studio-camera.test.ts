// @vitest-environment jsdom
import { Box3, DataArrayTexture, PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findFit, measureAct } from "@/components/games/world3d/hero/studio-reach";
import { LookViewer, type StudioShot } from "@/components/games/world3d/workshop/look-viewer";
import { raiseHero } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });

const FRONT: StudioShot = { height: 0.5, yaw: 0.25, pitch: 0.05, distance: 5.4 };
const SIDE: StudioShot = { height: 0.5, yaw: Math.PI / 2, pitch: 0.05, distance: 5.4 };
const HEADROOM = 3;

let frames: ((now: number) => void)[] = [];
let now = 0;
beforeEach(() => {
  [frames, now] = [[], 0];
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (draw: (now: number) => void) => frames.push(draw));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function openViewer(isStill = false) {
  let isActing = false;
  const drawn: StudioShot[] = [];
  const ratios: number[] = [];
  const studio = {
    resize: (_width: number, _height: number, ratio: number) => void ratios.push(ratio), show: async () => undefined, dispose: () => undefined, setLight: () => undefined,
    play: () => { isActing = true; },
    widen: (shot: StudioShot) => (isActing ? { ...shot, distance: shot.distance + HEADROOM } : shot),
    render: (shot: StudioShot) => void drawn.push(shot),
  };
  const host = document.createElement("div");
  Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  const viewer = new LookViewer<string>(host, { openStudio: () => studio, shot: FRONT, quality: "high", isStill, onPhase: () => undefined, onMove: () => undefined });
  viewer.show("герой");
  await Promise.resolve();
  await Promise.resolve();
  const run = (seconds: number) => {
    for (let left = Math.round(seconds * 60); left > 0; left -= 1) {
      now += 1000 / 60;
      frames.splice(0).forEach((draw) => draw(now));
    }
    return drawn.at(-1)!;
  };
  run(0.1);
  return { viewer, run, drawn, ratios, finishAct: () => { isActing = false; } };
}

it("на час дії камера плавно відходить, а потім вертається туди, де була", async () => {
  const { viewer, run, finishAct } = await openViewer();
  viewer.play("slash");
  const first = run(1 / 60).distance;
  expect(first).toBeGreaterThan(5.4);
  expect(first).toBeLessThan(6);
  expect(run(1).distance).toBeCloseTo(5.4 + HEADROOM, 1);
  finishAct();
  expect(run(3)).toEqual({ ...FRONT, distance: expect.closeTo(5.4, 2) });
});

it("людина торкнулась камери під час дії: далі вид лишається її", async () => {
  const { viewer, run, finishAct } = await openViewer();
  viewer.play("slash");
  run(1);
  viewer.turn(0.5);
  const chosen = run(1 / 60);
  expect(chosen.distance).toBeCloseTo(5.4 + HEADROOM, 1);
  finishAct();
  expect(run(2)).toEqual(chosen);
});

it("інший вид посеред дії теж охоплює весь рух, а після неї стає таким, як обрано", async () => {
  const { viewer, run, finishAct } = await openViewer();
  viewer.play("slash");
  run(0.2);
  viewer.aim(SIDE);
  expect(run(1 / 60)).toMatchObject({ yaw: SIDE.yaw, distance: expect.closeTo(5.4 + HEADROOM, 5) });
  finishAct();
  expect(run(3)).toMatchObject({ yaw: SIDE.yaw, distance: expect.closeTo(5.4, 2) });
});

it("без зайвого руху ракурс змінюється одразу", async () => {
  const { viewer, run, finishAct } = await openViewer(true);
  viewer.play("slash");
  expect(run(1 / 60).distance).toBe(5.4 + HEADROOM);
  finishAct();
  expect(run(1 / 60).distance).toBe(5.4);
});

it.each([false, true])("поки камеру крутять, кадр дрібніший, а нерухомий знову чіткий (без руху: %s)", async (isStill) => {
  vi.stubGlobal("devicePixelRatio", 2);
  const { viewer, run, ratios } = await openViewer(isStill);
  viewer.turn(0.5);
  run(0.1);
  expect(ratios.at(-1)).toBe(1.5);
  run(0.3);
  expect(ratios.at(-1)).toBe(2);
});

it("поки гортають список, кадр стоїть, а потім оживає", async () => {
  const { run, drawn } = await openViewer();
  document.body.dispatchEvent(new Event("scroll"));
  const before = drawn.length;
  run(0.1);
  expect(drawn.length).toBe(before);
  run(0.2);
  expect(drawn.length).toBeGreaterThan(before);
});

it.each([["greatsword", 1.55], ["spear", 2.1]] as const)("удар: %s весь у кадрі на телефоні й на широкому екрані", async (main, length) => {
  const { hero } = await raiseHero({ main, off: null });
  const carry = (hero as unknown as { carry: Parameters<typeof measureAct>[0]["carry"] }).carry;
  const boxes = new Map([[main as string, new Box3(new Vector3(-0.1, -length / 2, -0.05), new Vector3(0.1, length / 2, 0.05))]]);
  const points = measureAct({ ghost: hero as never, carry, boxes, pose: "armed", act: "slash", lookAt: new Vector3(0, 1.6, 9) })!;
  expect(Math.max(...points.map(({ z }) => z))).toBeGreaterThan(1.2);
  for (const aspect of [390 / 500, 1440 / 900]) for (const { yaw, pitch } of [FRONT, SIDE]) {
    const camera = new PerspectiveCamera(24, aspect, 0.1, 90), target = new Vector3(0, 0.9, 0);
    const { distance, rise } = findFit(points, target, { yaw, pitch }, camera);
    target.y += rise;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const seen = points.map((point) => point.clone().project(camera));
    expect(Math.max(...seen.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)]))).toBeLessThan(1);
  }
});
