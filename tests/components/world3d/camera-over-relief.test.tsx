// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import { EMPTY_RUNTIME, type TerrainNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import type { Vec3Mm } from "@/rules/world3d/units";

const FRAME = 1 / 60;
const buildPlace = (nodes: readonly WorldNode[]) => ({ nodes, ground: readGround(nodes), space: buildWorldSpace(nodes, EMPTY_RUNTIME) });
const MILL = buildPlace(buildMillWorld().nodes);
/// Водоспад млина падає на 7,7 м біля z = 6; річка тече вздовж x ≈ 4,6.
const UPSTREAM = [4.6, -16] as const;
const DOWNSTREAM = [4.6, 26] as const;
/// Берег над урвищем річки: земля за два метри збоку падає.
const RIM = [12.5, 29] as const;
/// Стільки точок землі за кадр коштував старий пошук нахилу на середній відстані.
const MOST_LOOKS = 108;
/// Найшвидше, що ціль і камера міняють висоту між кадрами, м/с: ціль — частка відстані, камера — ще й схил рельєфу під нею.
const findTargetLimit = (distance: number) => Math.max(4, distance * 0.4) * 1.02;
/// Камера йде за ціллю й заразом об’їжджає скелю, на третину швидше за саму ціль.
const findCameraLimit = (distance: number) => findTargetLimit(distance) * 2.35;

type Held = { right?: number; back?: number };
type Frame = { target: Vector3; camera: Vector3; yaw: number; pitch: number; gap: number };

const opened: WorldNavigator[] = [];
beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined }));
afterEach(() => { opened.splice(0).forEach((navigator) => navigator.dispose()); vi.unstubAllGlobals(); });

function openView([x, z]: readonly [number, number], outlook: { yaw: number; distance: number; pitch?: number }, { nodes, ground, space } = MILL) {
  const counted = { ...ground, findHeight: vi.fn(ground.findHeight) };
  const rig = new CameraRig();
  rig.resize(1.6);
  const hero = { key: "hero:5", spot: new Vector3(), yaw: 1, walk: null as object | null, view: { size: "MEDIUM" }, person: { conditions: [] } };
  const stage = { rig, nodes, space, world: { ground: counted, isUnderground: false }, cutaway: { isWhole: false, findHallAt: () => null } };
  const crew = { listLeaders: () => [], hiddenKey: null, list: () => [hero], find: (key: string | null) => (key === hero.key ? hero : null) };
  const navigator = new WorldNavigator({ stage, crew, storageKey: "погляд", onMode: () => {}, onLevel: () => {} } as unknown as ConstructorParameters<typeof WorldNavigator>[0]);
  opened.push(navigator);
  const findStand = (atX: number, atZ: number) => ground.findHeight(atX, atZ)! * 1000;
  const step = ({ back = 0, right = 0 }: Held = {}): Frame => {
    navigator.update(FRAME, { turn: 0, right, back });
    rig.update(FRAME);
    const { position } = rig.camera;
    const way = rig.camera.getWorldDirection(new Vector3());
    return { target: rig.now.target.clone(), camera: position.clone(), yaw: Math.atan2(-way.x, -way.z), pitch: Math.asin(-way.y), gap: position.y - (ground.findHeight(position.x, position.z) ?? -Infinity) };
  };
  const run = (seconds: number, held?: Held) => Array.from({ length: Math.round(seconds / FRAME) }, () => step(held));
  navigator.lookAt([x * 1000, findStand(x, z), z * 1000], { isInstant: true, ...outlook });
  rig.look({ pitch: outlook.pitch ?? 0.6 }, true);
  run(1);
  return { navigator, rig, hero, step, run, counted, findStand };
}

/// Тримає клавішу, доки ціль не пройде стільки метрів.
function walk(mill: ReturnType<typeof openView>, held: Held, meters: number): Frame[] {
  mill.step(held);
  mill.run(1);
  const start = mill.rig.want.target.clone();
  const frames = [mill.step()];
  while (Math.hypot(mill.rig.want.target.x - start.x, mill.rig.want.target.z - start.z) < meters && frames.length < 3000) frames.push(mill.step(held));
  return [...frames, ...mill.run(1)];
}

const findTopSpeed = (frames: readonly Frame[], read: (frame: Frame) => number) => Math.max(...frames.slice(1).map((frame, index) => Math.abs(read(frame) - read(frames[index])))) / FRAME;
/// Скільки метрів ціль пройшла не в той бік, куди веде рельєф.
const findBacktrack = (frames: readonly Frame[], way: 1 | -1) => frames.slice(1).reduce((sum, frame, index) => sum + Math.max(0, -way * (frame.target.y - frames[index].target.y)), 0);

function expectCalm(frames: readonly Frame[], { yaw, pitch = 0.6, distance }: { yaw: number; pitch?: number; distance: number }) {
  for (const frame of frames) {
    expect(Math.cos(frame.yaw - yaw)).toBeCloseTo(1, 8);
    expect(frame.pitch).toBeCloseTo(pitch, 5);
  }
  expect(Math.min(...frames.map(({ gap }) => gap))).toBeGreaterThan(0.5);
  expect(findTopSpeed(frames, ({ target }) => target.y)).toBeLessThanOrEqual(findTargetLimit(distance));
  expect(findTopSpeed(frames, ({ camera }) => camera.y)).toBeLessThanOrEqual(findCameraLimit(distance));
}

describe.each([["близько", 8, 5], ["середньо", 24, 3], ["далеко", 60, 0.5]] as const)("млин, камера %s", (_, distance, drop) => {
  it.each([
    ["Уперед зі скелі вниз", UPSTREAM, Math.PI, { back: -1 }, -1],
    ["Уперед до скелі знизу", DOWNSTREAM, 0, { back: -1 }, 1],
    ["Назад униз", UPSTREAM, 0, { back: 1 }, -1],
    ["Назад угору", DOWNSTREAM, Math.PI, { back: 1 }, 1],
    ["D вниз", UPSTREAM, -Math.PI / 2, { right: 1 }, -1],
    ["A угору", DOWNSTREAM, -Math.PI / 2, { right: -1 }, 1],
  ] as const)("%s через водоспад: нахил і поворот сталі, висота йде плавно в один бік", (_name, from, yaw, held, way) => {
    const mill = openView(from, { yaw, distance });
    const frames = walk(mill, held, 42);
    expectCalm(frames, { yaw, distance });
    expect((frames.at(-1)!.target.y - frames[0].target.y) * way).toBeGreaterThan(drop);
    expect(findBacktrack(frames, way)).toBeLessThan(0.1);
  });

  it.each([["Уперед", 0, { back: -1 }], ["Назад", Math.PI, { back: 1 }], ["A", -Math.PI / 2, { right: -1 }], ["D", Math.PI / 2, { right: 1 }]] as const)("%s уздовж краю урвища не гойдає погляд", (_name, yaw, held) => {
    const frames = walk(openView(RIM, { yaw, distance }), held, 22);
    expectCalm(frames, { yaw, distance });
    const heights = frames.map(({ target }) => target.y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.6);
  });

  it("за кадр читає землю не частіше, ніж старий пошук нахилу", () => {
    const mill = openView(UPSTREAM, { yaw: Math.PI, distance });
    mill.run(1, { back: -1 });
    mill.counted.findHeight.mockClear();
    mill.run(1, { back: -1 });
    expect(mill.counted.findHeight.mock.calls.length * FRAME).toBeLessThan(MOST_LOOKS / 1.5);
  });
});

it("горбки в долоню заввишки погляду не гойдають", () => {
  const side = 60;
  const heights = Array.from({ length: (side + 1) ** 2 }, (_, index) => (Math.floor(index / 4) % 2 ? 300 : 0));
  const field = buildPlace([{ id: "ground", kind: "terrain", name: "", at: [-30_000, 0, -30_000], yaw: 0, columns: side, rows: side, cell: 1000, heights, paint: "g".repeat(side * side) } as unknown as TerrainNode]);
  for (const distance of [8, 24]) {
    const heightsSeen = walk(openView([0, 15], { yaw: 0, distance }, field), { back: -1 }, 25).map(({ target }) => target.y);
    expect(Math.max(...heightsSeen) - Math.min(...heightsSeen)).toBeLessThan(0.02);
  }
});

const fly = (place: ReturnType<typeof openView>, seconds: number, held: Partial<{ right: number; back: number; rise: number }>) => {
  for (let at = 0; at < seconds / FRAME; at += 1) {
    place.navigator.update(FRAME, { turn: 0, right: 0, back: 0, ...held });
    place.rig.update(FRAME);
  }
};
const FLAT = buildPlace([{ id: "ground", kind: "terrain", name: "", at: [-60_000, 0, -60_000], yaw: 0, columns: 60, rows: 60, cell: 2000, heights: Array.from({ length: 61 ** 2 }, () => 0), paint: "g".repeat(3600) } as unknown as TerrainNode]);

it.each([0.3, 0.6, 1.1, 1.484])("W за нахилу %f веде камеру вперед над землею й не міняє ні висоти, ні відстані", (pitch) => {
  const field = openView([0, 0], { yaw: 0, distance: 24, pitch }, FLAT);
  const { height, ...start } = { height: field.rig.camera.position.y, target: field.rig.want.target.clone() };
  for (let at = 0; at < 40; at += 1) {
    fly(field, FRAME, { back: -1 });
    expect(field.rig.camera.position.y).toBeCloseTo(height, 3);
  }
  expect(field.rig.want).toMatchObject({ distance: 24, pitch });
  expect(start.target.z - field.rig.want.target.z).toBeGreaterThan(40 * FRAME * 25);
  fly(field, 40 * FRAME, { back: 1 });
  expect(field.rig.want.target.z).toBeCloseTo(start.target.z, 5);
});

it("удалині W швидший, а навскоси — не швидший, ніж прямо", () => {
  const measure = (distance: number, held: { right?: number; back: number }) => {
    const field = openView([0, 0], { yaw: 0, distance }, FLAT);
    fly(field, 0.5, held);
    return Math.hypot(field.rig.want.target.x, field.rig.want.target.z) / 0.5;
  };
  const speeds = [3.2, 15, 24, 60].map((distance) => measure(distance, { back: -1 }));
  expect(speeds).toEqual([...speeds].sort((left, right) => left - right));
  expect(speeds[1]).toBeGreaterThan(18);
  expect(measure(15, { right: 1, back: -1 })).toBeCloseTo(speeds[1], 0);
});

it("гравець підняв погляд понад обрій — W веде вперед і вгору, S повертає вниз", () => {
  const field = openView([0, 0], { yaw: 0, distance: 15, pitch: 0.6 }, FLAT);
  field.navigator.turn(0, -1.2);
  fly(field, 1, {});
  expect(field.rig.camera.getWorldDirection(new Vector3()).y).toBeGreaterThan(0.5);
  const start = field.rig.camera.position.clone();
  fly(field, 1, { back: -1 });
  expect(field.rig.camera.position.y).toBeGreaterThan(start.y + 5);
  expect(field.rig.camera.position.z).toBeLessThan(start.z - 10);
  fly(field, 2, { back: 1 });
  expect(field.rig.camera.position.y).toBeCloseTo(start.y, 0);
});

it("Пробіл веде камеру вгору рівно й весь час, Shift — униз аж до підлоги, а далі сідає сама камера", () => {
  const field = openView([0, 0], { yaw: 0, distance: 15, pitch: 0.7 }, FLAT);
  const heights: number[] = [];
  for (let at = 0; at < 50; at += 1) {
    fly(field, FRAME, { rise: 1 });
    heights.push(field.rig.camera.position.y);
  }
  const steps = heights.slice(1).map((height, at) => height - heights[at]);
  expect(Math.min(...steps)).toBeGreaterThan(0);
  expect(Math.max(...steps)).toBeLessThan(FRAME * 7);
  const [start, spot] = [field.rig.camera.position.y, field.rig.camera.position.clone()];
  fly(field, 1, { rise: -1 });
  expect(field.rig.camera.position.y).toBeLessThan(start - 4);
  fly(field, 6, { rise: -1 });
  const { position } = field.rig.camera;
  expect(position.y).toBeLessThan(3);
  expect(position.y).toBeGreaterThan(0.5);
  expect(Math.hypot(position.x - spot.x, position.z - spot.z)).toBeLessThan(4);
  expect(field.navigator.mode).toBe("free");
});

it("колесо назад — далі, вище й крутіше; вперед — нижче й пологіше, а власний нахил гравця лишається", () => {
  const field = openView([0, 0], { yaw: 0, distance: 15, pitch: 0.7 }, FLAT);
  const readPitch = () => field.rig.want.pitch;
  const roll = (count: number, factor: number) => { for (let at = 0; at < count; at += 1) field.navigator.zoom(factor, null); };
  roll(10, 1.08);
  const far = readPitch();
  expect(far).toBeGreaterThan(0.79);
  roll(10, 1 / 1.08);
  expect(readPitch()).toBeCloseTo(0.7, 6);
  field.navigator.turn(0, 0.3);
  roll(1, 1.08);
  roll(1, 1 / 1.08);
  expect(readPitch()).toBeCloseTo(1, 6);
  roll(20, 0.9);
  expect(readPitch()).toBeLessThan(0.8);
});

it("жест і колесо над урвищем: поворот той самий, нахил веде лише колесо, камера над землею", () => {
  const mill = openView([4.6, 0], { yaw: Math.PI, distance: 24 });
  const frames: Frame[] = [];
  for (let at = 0; at < 90; at += 1) {
    mill.navigator.pan(0, 14, 800);
    if (at % 5 === 0) mill.navigator.zoom(at < 45 ? 0.96 : 1.04, [4600, 0, 12_000]);
    frames.push(mill.step());
  }
  for (const { yaw, pitch } of frames) {
    expect(Math.cos(yaw - Math.PI)).toBeCloseTo(1, 8);
    expect(Math.abs(pitch - 0.6)).toBeLessThan(0.12);
  }
  expect(frames.at(-1)!.pitch).toBeCloseTo(0.6, 1);
  expect(Math.min(...frames.map(({ gap }) => gap))).toBeGreaterThan(0.5);
});

it("герой іде з плато вниз: камера проводжає його з тим самим нахилом і поворотом", () => {
  const mill = openView([12.5, 26], { yaw: 0.4, distance: 15 });
  mill.hero.spot.set(12.5, mill.findStand(12.5, 26) / 1000, 26);
  mill.navigator.setMode("follow", mill.hero.key);
  mill.hero.walk = {};
  const frames: Frame[] = [];
  for (let at = 0; at < 240; at += 1) {
    const [x, z] = [12.5 - at * 0.033, 26];
    mill.hero.spot.set(x, mill.findStand(x, z) / 1000, z);
    frames.push(mill.step());
  }
  expect(frames[0].target.y - frames.at(-1)!.target.y).toBeGreaterThan(2);
  for (const { yaw, pitch } of frames) expect([Math.cos(yaw - 0.4), pitch]).toEqual([expect.closeTo(1, 8), expect.closeTo(0.6, 5)]);
  expect(Math.min(...frames.map(({ gap }) => gap))).toBeGreaterThan(0.45);
});

it("скеля між камерою й героєм піднімає або підводить камеру, доки героя не видно", () => {
  const spots = [[6.5, 9], [3, 9], [4.6, 12], [8, 14]] as const;
  let seen = 0;
  for (const [x, z] of spots) for (let turn = 0; turn < 8; turn += 1) {
    const mill = openView([x, z], { yaw: (turn * Math.PI) / 4, distance: 24 });
    mill.hero.spot.set(x, mill.findStand(x, z) / 1000, z);
    mill.navigator.setMode("follow", mill.hero.key);
    const { camera, pitch, gap } = mill.run(3).at(-1)!;
    expect(pitch).toBeCloseTo(0.6, 5);
    expect(gap).toBeGreaterThan(0.5);
    /// Плавця у глибокій воді шукаємо на поверхні.
    const surface = (MILL.space.findWaterTop([x * 1000, mill.hero.spot.y * 1000, z * 1000]) ?? -Infinity) / 1000;
    const head = mill.hero.spot.clone().setY(Math.max(mill.hero.spot.y + 1.6, surface + 0.3));
    const isHidden = Array.from({ length: 40 }, (_, step) => camera.clone().lerp(head, step / 40)).some((point) => point.y < (MILL.ground.findHeight(point.x, point.z) ?? -Infinity));
    /// Стіна, вища за голову, ближче за найменшу відстань камери: звідси за сталого нахилу героя не показати.
    const isUnderCliff = Array.from({ length: 16 }, (_, step) => (step + 1) * 0.2).some((gone) =>
      (MILL.ground.findHeight(x + Math.sin((turn * Math.PI) / 4) * gone, z + Math.cos((turn * Math.PI) / 4) * gone) ?? -Infinity) > head.y + gone);
    if (!isUnderCliff) expect(isHidden, `${x}, ${z}, ${turn * 45}°`).toBe(false);
    if (!isHidden) seen += 1;
  }
  expect(seen).toBeGreaterThanOrEqual(23);
});

it("збережений погляд повертається рівно таким, яким його лишили", () => {
  const saved = [4.6, 1.5, 12, 0.7, 0.42, 30];
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(saved), setItem: () => undefined });
  const mill = openView([4.6, 0], { yaw: 0, distance: 8 });
  expect(mill.navigator.restore()).toBe(true);
  mill.run(1);
  const { target, yaw, pitch, distance } = mill.rig.now;
  expect([...target.toArray(), yaw, pitch, distance].map((value) => Math.round(value * 1000) / 1000)).toEqual(saved);
});

it("соляна печера: камера стоїть над зрізаною скелею з будь-якого боку, нахил сталий", () => {
  const { nodes, ground, space } = buildPlace(buildSaltWorld().nodes);
  const rock = new RockCut();
  rock.show(nodes, true);
  const corners = [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]];
  const spots = nodes.flatMap((hall) => (hall.kind === "zone" && hall.use === "interior" ? corners.flatMap(([right, down]) => {
    const [x, z] = [hall.at[0] + right * hall.size[0], hall.at[2] + down * hall.size[2]];
    const floor = space.listSurfaces(x, z).map(({ y }) => y).find((y) => Math.abs(y - hall.at[1]) < 3000);
    return floor === undefined ? [] : [[x, floor, z] as Vec3Mm];
  }) : []));
  const buried: string[] = [];
  for (const at of spots) for (let turn = 0; turn < 8; turn += 1) for (const distance of [5, 17]) {
    const rig = new CameraRig();
    const stage = { rig, rock, nodes, space, world: { ground, isUnderground: true }, cutaway: { isWhole: false } };
    const navigator = new WorldNavigator({ stage, crew: { listLeaders: () => [], hiddenKey: null, list: () => [], find: () => null }, storageKey: "печера", onMode: () => {}, onLevel: () => {} } as unknown as ConstructorParameters<typeof WorldNavigator>[0]);
    opened.push(navigator);
    navigator.lookAt(at, { distance, yaw: (turn * Math.PI) / 4, isInstant: true });
    for (let frame = 0; frame < 30; frame += 1) { navigator.update(0.05, { turn: 0, right: 0, back: 0 }); rig.update(0.05); }
    const { position } = rig.camera;
    rock.update(at, position, ground, false);
    const height = ground.findHeight(position.x, position.z);
    if (height !== null && position.y < rock.findTop(position.x, position.z, height) + 0.3) buried.push(`${at} ${turn * 45}° ${distance} м`);
    expect(Math.asin(-rig.camera.getWorldDirection(new Vector3()).y)).toBeCloseTo(rig.want.pitch, 5);
  }
  expect(spots.length).toBeGreaterThan(12);
  expect(buried).toEqual([]);
});
