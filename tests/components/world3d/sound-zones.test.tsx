// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WallNode, type WorldNode, type ZoneNode, type ZoneSound } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
/// Перше складання модулів — під час збору, а не в межі часу першого тесту.
import "@/components/games/world3d/sound/open-sound";

const buildBuffer = (length: number) => ({ length, duration: 40, sampleRate: 32_000, numberOfChannels: 1, getChannelData: () => new Float32Array(length) });
const audio = { state: "running", currentTime: 0, sampleRate: 100, destination: {}, listener: {}, addEventListener: vi.fn(), createBuffer: (_: number, length: number) => buildBuffer(length), decodeAudioData: async () => buildBuffer(4) };
vi.mock("@/lib/components/game/play-roll-chime", () => ({ findAudioContext: () => audio }));

const param = () => ({ value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
const opened: FakeNode[] = [];
class FakeNode {
  constructor(_: unknown, readonly options: { buffer?: unknown; loop?: boolean } = {}) { opened.push(this); }
  gain = param();
  positionX = param();
  positionY = param();
  positionZ = param();
  next: unknown[] = [];
  onended: (() => void) | null = null;
  connect = (next: unknown) => { this.next.push(next); return next; };
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn(() => this.onended?.());
}
const asked: string[] = [];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const readGoal = ({ gain }: FakeNode) => gain.setTargetAtTime.mock.lastCall?.[0] as number;
const listLoops = () => opened.filter(({ options, stop }) => options.loop && !stop.mock.calls.length);
const readLoudness = () => listLoops().map((source) => readGoal(source.next[0] as FakeNode));
const listZoneFiles = () => asked.filter((url) => url.startsWith("/sounds/ambience/"));

const buildZone = (id: string, key: ZoneSound["key"], x: number, patch: Partial<ZoneNode> = {}): ZoneNode => ({
  id, kind: "zone", use: "sound", at: [x, 0, 0], yaw: 0, size: [6000, 3000, 6000], sound: { key, volume: 100, reachMm: 5000 }, ...patch,
});
const tavern = buildZone("tavern", "tavern", 0);
const wall: WallNode = { id: "wall", kind: "wall", at: [4000, -1000, 0], yaw: 90, size: [20_000, 9000, 300], material: "fieldstone", openings: [] };

beforeEach(() => {
  vi.resetModules();
  asked.length = 0;
  opened.length = 0;
  Object.assign(audio.listener, Object.fromEntries(["positionX", "positionY", "positionZ", "forwardX", "forwardZ"].map((name) => [name, param()])));
  for (const name of ["GainNode", "DynamicsCompressorNode", "ConvolverNode", "PannerNode", "AudioBufferSourceNode"]) vi.stubGlobal(name, FakeNode);
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData = async () => buildBuffer(4); });
  vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return new Response(new ArrayBuffer(16)); });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 1000));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function enterWorld(nodes: WorldNode[]) {
  const { openSound } = await import("@/components/games/world3d/sound/open-sound");
  const { useSoundLevels } = await import("@/components/games/world3d/sound/sound-levels");
  let phase: "loading" | "ready" = "loading";
  const sound = openSound({
    stage: { space: buildWorldSpace(nodes) }, crew: { list: () => [] }, hud: { getState: () => ({ phase }) }, readView: () => ({ ambience: [] }),
    sync: { snapshot: { runtime: EMPTY_RUNTIME }, document: { settings: { ...DEFAULT_WORLD_SETTINGS, windPercent: 0 }, nodes } },
  } as unknown as Parameters<typeof openSound>[0]);
  const stand = async (x: number, frames = 4) => {
    for (let frame = 0; frame < frames; frame += 1) { sound.setListener(new Vector3(x, 0, 0), 0); await flush(); }
  };
  return { sound, stand, useSoundLevels, showReady: () => { phase = "ready"; } };
}

async function standIn(nodes: WorldNode[], x: number) {
  const world = await enterWorld(nodes);
  world.showReady();
  await world.stand(x, 6);
  return world;
}

it("до першого кадру — жодного запиту, далеку зону не вантажить, а ближню просить один раз", async () => {
  const { stand, showReady } = await enterWorld([tavern]);
  await stand(0);
  expect(asked).toEqual([]);
  showReady();
  await stand(9000 / 1000 + 30);
  expect(listZoneFiles()).toEqual([]);
  await stand(6);
  await stand(0);
  expect(listZoneFiles()).toEqual(["/sounds/ambience/tavern.mp3"]);
});

it("гучність росте з наближенням, а за межею чутності звук зникає", async () => {
  const { stand } = await standIn([tavern], 6);
  const [edge] = readLoudness();
  await stand(2);
  const [inside] = readLoudness();
  await stand(0);
  const [middle] = readLoudness();
  expect(0 < edge && edge < inside && inside < middle).toBe(true);
  expect(middle).toBe(1);
  await stand(9);
  expect(listLoops()).toEqual([]);
});

it("зони складаються, разом звучать не більше чотирьох найближчих", async () => {
  const keys = ["rain", "fire", "tavern", "cave", "sea", "battle"] as const;
  await standIn(keys.map((key, index) => buildZone(key, key, index * 600)), 0);
  expect(listLoops()).toHaveLength(4);
  expect(listZoneFiles().sort()).toEqual(["cave", "fire", "rain", "tavern"].map((key) => `/sounds/ambience/${key}.mp3`));
});

it("дві зони з тим самим записом — один голос, гучніший за кожну", async () => {
  await standIn([tavern], 5);
  const [alone] = readLoudness();
  opened.length = 0;
  await standIn([tavern, buildZone("second", "tavern", 0)], 5);
  expect(listLoops()).toHaveLength(1);
  expect(readLoudness()[0]).toBeCloseTo(alone * 2);
});

it("стіна приглушує зону так само, як решту звуків", async () => {
  await standIn([tavern], 5);
  const [open] = readLoudness();
  opened.length = 0;
  await standIn([tavern, wall], 5);
  expect(readLoudness()[0]).toBeCloseTo(open * 0.4);
});

it("вимкнений звук і прихована вкладка: загальна гучність нуль, петлю прибрано, нових не просить", async () => {
  const { stand, useSoundLevels } = await standIn([tavern], 0);
  const [, out] = opened;
  useSoundLevels.setState({ isOn: false });
  expect(readGoal(out)).toBe(0);
  await stand(0);
  expect(listLoops()).toEqual([]);
  useSoundLevels.setState({ isOn: true });
  await stand(0);
  expect(listLoops()).toHaveLength(1);
  vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(readGoal(out)).toBe(0);
  await stand(0);
  expect(listLoops()).toEqual([]);
  expect(listZoneFiles()).toHaveLength(2);
});

it("свій запис майстра грає з його бібліотеки й змовкає, щойно зону полишено", async () => {
  const id = "0b6f3c1e-8a2d-4c4e-9f00-1234567890ab";
  const { stand } = await standIn([buildZone("own", `own:${id}`, 0)], 0);
  expect(asked).toContain(`/scene-sounds/${id}`);
  expect(listLoops()).toHaveLength(1);
  await stand(40);
  expect(listLoops()).toEqual([]);
});

it("20 входів і виходів зі сцени не лишають жодного приєднаного вузла", async () => {
  for (let visit = 0; visit < 20; visit += 1) {
    const { sound } = await standIn([tavern, buildZone("sea", "sea", 1000)], 0);
    expect(listLoops()).toHaveLength(2);
    sound.dispose();
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(opened.length).toBeGreaterThan(200);
  expect(opened.filter(({ disconnect }) => !disconnect.mock.calls.length)).toEqual([]);
});

it("зону полишено до кінця завантаження — голос не лишається", async () => {
  let deliver = () => {};
  const answer = fetch;
  const { stand, sound } = await standIn([tavern], 40);
  vi.stubGlobal("fetch", (url: string) => (url.includes("tavern") ? new Promise<Response>((resolve) => { deliver = () => resolve(new Response(new ArrayBuffer(16))); }) : answer(url)));
  await stand(0);
  await stand(40);
  deliver();
  await stand(40);
  expect(listLoops()).toEqual([]);
  await stand(0);
  sound.dispose();
  const count = opened.length;
  deliver();
  await flush();
  expect(opened).toHaveLength(count);
});

it("зона «Відлуння» відлунює сильніше за кімнату, а поза нею просто неба луни немає", async () => {
  const cave = buildZone("cave", "cave", 0, { use: "echo", sound: undefined });
  const { stand } = await standIn([cave], 0);
  const echo = opened.find(({ next }) => next.some((node) => (node as FakeNode).options?.buffer !== undefined))!;
  expect(readGoal(echo)).toBe(0.7);
  await stand(20);
  expect(readGoal(echo)).toBe(0);
});
