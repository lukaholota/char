import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startSceneTrack } from "@/lib/components/game/scene-sounds";

const audio = vi.hoisted(() => ({ context: null as unknown }));
vi.mock("@/lib/components/game/play-roll-chime", () => ({ findAudioContext: () => audio.context, UNLOCK_EVENTS: [] }));

type FakeSource = { loop: boolean; onended?: () => void; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };
let sources: FakeSource[];

const KEY = "own:0b6f3c1e-8a2d-4c4e-9f00-1234567890ab";
const buildState = (offset: number, isLooped = false) => ({ offset, isLooped, isShort: true, volume: 1 });

beforeEach(() => {
  vi.useFakeTimers();
  sources = [];
  audio.context = {
    state: "running",
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain: { value: 0, setTargetAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
    createBufferSource: () => {
      const source = { loop: false, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      sources.push(source);
      return source;
    },
    decodeAudioData: async () => ({ duration: 10 }),
  };
  vi.stubGlobal("fetch", async () => new Response(new ArrayBuffer(16)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function startTrack(offset: number, isLooped = false) {
  const player = startSceneTrack(KEY, buildState(offset, isLooped))!;
  await vi.advanceTimersByTimeAsync(1);
  return player;
}

it("звук, що дійшов із запізненням, грає з початку, а кінець за годинником майстра його не перезапускає", async () => {
  const player = await startTrack(0.8);
  expect(sources[0].start).toHaveBeenCalledWith(0, 0);
  await vi.advanceTimersByTimeAsync(9_250);
  player.sync(buildState(10.05));
  expect(sources).toHaveLength(1);
  sources[0].onended!();
  player.sync(buildState(10.9));
  expect(sources).toHaveLength(1);
});

it("дограний звук грає знову після нового запуску", async () => {
  const player = await startTrack(0);
  await vi.advanceTimersByTimeAsync(10_000);
  sources[0].onended!();
  player.sync(buildState(0));
  expect(sources).toHaveLength(2);
});

it("повтор вмикається посеред гри без перезапуску, а перемотка починає з нового місця", async () => {
  const player = await startTrack(0);
  await vi.advanceTimersByTimeAsync(4_000);
  player.sync(buildState(4, true));
  expect(sources).toHaveLength(1);
  expect(sources[0].loop).toBe(true);
  await vi.advanceTimersByTimeAsync(7_000);
  player.sync(buildState(1, true));
  expect(sources).toHaveLength(1);
  player.sync(buildState(6, true));
  expect(sources[0].stop).toHaveBeenCalled();
  expect(sources[1].start).toHaveBeenCalledWith(0, 6);
});
