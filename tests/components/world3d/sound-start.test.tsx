// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EMPTY_RUNTIME } from "@/rules/world3d/protocol";
/// Перше складання модулів — під час збору, а не в межі часу першого тесту.
import "@/components/games/world3d/sound/open-sound";

type Phase = "loading" | "ready";
const audio = { state: "running", currentTime: 0, sampleRate: 100, destination: {}, addEventListener: vi.fn(), createBuffer: (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) }), decodeAudioData: async () => ({ duration: 1 }) };
vi.mock("@/lib/components/game/play-roll-chime", () => ({ findAudioContext: () => audio }));
vi.mock("@/components/games/world3d/sound/world-ambience", () => ({
  listAmbientSources: () => [],
  listCastZoneSounds: () => [],
  playAmbience: (mixer: { setLoop(name: string, wanted: object): void }) => mixer.setLoop("water", { gain: 1, at: null }),
}));

const param = () => ({ value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
const opened: FakeNode[] = [];
class FakeNode {
  constructor(_: unknown, readonly options: { buffer?: unknown; pan?: number } = {}) { opened.push(this); }
  gain = param();
  pan = param();
  connect = (next: unknown) => next;
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}
const asked: string[] = [];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetModules();
  asked.length = 0;
  opened.length = 0;
  for (const name of ["GainNode", "DynamicsCompressorNode", "ConvolverNode", "StereoPannerNode", "AudioBufferSourceNode"]) vi.stubGlobal(name, FakeNode);
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return new Response(new ArrayBuffer(16)); });
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 1000));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function enterWorld() {
  const { openSound } = await import("@/components/games/world3d/sound/open-sound");
  let phase: Phase = "loading";
  const document = { nodes: [] };
  const sound = openSound({
    stage: { space: {} }, crew: { list: () => [] }, sync: { snapshot: { runtime: EMPTY_RUNTIME }, document }, hud: { getState: () => ({ phase }) }, readView: () => ({ ambience: [] }),
  } as unknown as Parameters<typeof openSound>[0]);
  const draw = async () => { sound.setListener(new Vector3(), 0); await flush(); };
  return { sound, draw, showReady: () => { phase = "ready"; } };
}

it("до першого керованого кадру нічого не просить, далі кліпи й лише потім петлі", async () => {
  const { sound, draw, showReady } = await enterWorld();
  await draw();
  sound.play({ name: "door-open", at: null });
  await draw();
  showReady();
  await draw();
  expect(asked).toEqual([]);
  await draw();
  expect(asked).toEqual([expect.stringContaining("/world3d/sounds/clips-")]);
  await draw();
  await draw();
  expect(asked).toEqual([expect.stringContaining("clips-"), expect.stringContaining("loop-water-")]);
});

it("повторний вхід бере готові кліпи", async () => {
  for (const visit of [1, 2]) {
    const { sound, draw, showReady } = await enterWorld();
    showReady();
    for (let frame = 0; frame < 4; frame += 1) await draw();
    sound.dispose();
    expect(asked.filter((url) => url.includes("clips-")), `вхід ${visit}`).toHaveLength(1);
  }
});

it("скасований звук змовкає сам, сусідній звучить далі", async () => {
  const { sound, draw, showReady } = await enterWorld();
  showReady();
  for (let frame = 0; frame < 3; frame += 1) await draw();
  opened.length = 0;
  const cancel = sound.play({ name: "door-open", at: new Vector3(), delay: 0.5 });
  sound.play({ name: "arcane-hit", at: new Vector3(3, 0, 0), delay: 0.5, isMagic: true });
  const [first, second] = opened.filter(({ start }) => start.mock.calls.length);
  cancel();
  expect(first.stop).toHaveBeenCalledTimes(1);
  expect(second.stop).not.toHaveBeenCalled();
});

it("петля, що не завантажилась, пробує знову пізніше, а не мовчить до кінця", async () => {
  const { draw, showReady } = await enterWorld();
  showReady();
  const answer = fetch;
  vi.stubGlobal("fetch", async (url: string) => (url.includes("loop-") ? (asked.push(url), new Response(null, { status: 503 })) : answer(url)));
  const countLoops = () => asked.filter((url) => url.includes("loop-")).length;
  for (let frame = 0; frame < 6; frame += 1) await draw();
  expect(countLoops()).toBe(1);
  audio.currentTime = 30;
  await draw();
  expect(countLoops()).toBe(2);
  audio.currentTime = 0;
});

it("удар до приходу кліпів не німий: глухий удар, а запис, що встиг до своєї миті, звучить сам", async () => {
  let deliver = () => {};
  vi.stubGlobal("fetch", (url: string) => new Promise<Response>((resolve) => { asked.push(url); deliver = () => resolve(new Response(new ArrayBuffer(16))); }));
  const { sound, draw, showReady } = await enterWorld();
  showReady();
  for (let frame = 0; frame < 3; frame += 1) await draw();
  opened.length = 0;
  const listStarted = () => opened.filter(({ start }) => start.mock.calls.length);
  sound.play({ name: "arcane-hit", at: new Vector3() });
  const cancel = sound.play({ name: "door-open", at: new Vector3(5, 0, 0), delay: 0.05 });
  sound.play({ name: "arcane-hit", at: new Vector3(3, 0, 0), delay: 0.05 });
  await flush();
  expect(listStarted()).toHaveLength(1);
  const [thud] = listStarted();
  expect(thud.start.mock.calls[0]).toHaveLength(1);
  cancel();
  deliver();
  await new Promise((resolve) => setTimeout(resolve, 80));
  expect(listStarted()).toHaveLength(2);
  expect(listStarted()[1].options.buffer).not.toBe(thud.options.buffer);
  sound.dispose();
  sound.play({ name: "arcane-hit", at: null });
  await flush();
  expect(listStarted()).toHaveLength(2);
});

it("джерело біля точки камери не перескакує з вуха в вухо, а далеке не йде в одне вухо цілком", async () => {
  const { sound, draw, showReady } = await enterWorld();
  showReady();
  for (let frame = 0; frame < 3; frame += 1) await draw();
  const findPan = (x: number) => {
    opened.length = 0;
    sound.play({ name: "door-open", at: new Vector3(x, 0, 0) });
    return opened.find(({ options }) => options.pan !== undefined)!.options.pan!;
  };
  expect(Math.abs(findPan(0.001))).toBeLessThan(0.001);
  audio.currentTime += 1;
  expect(Math.abs(findPan(-0.001))).toBeLessThan(0.001);
  audio.currentTime += 1;
  expect(findPan(40)).toBeCloseTo(0.5);
});
