// @vitest-environment jsdom
import { BoxGeometry, GreaterDepth, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Vector3, type Material } from "three";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ModelStore } from "@/components/games/world3d/assets/model-loader";
import { holdWorld } from "@/components/games/world-hold";
import { listWorldPeople, type WorldPerson } from "@/components/games/world3d/actors/people";
import type { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import type { WorldActorMove, WorldActorView } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";

const figures: { root: Group; dispose: Mock }[] = [];
function buildFigure(kind: string) {
  const root = new Group();
  const figure = { kind, root, height: 1, update: vi.fn(), play: vi.fn(), setDown: vi.fn(), setProne: vi.fn(), setAlert: vi.fn(), jumpTo: vi.fn(), dispose: vi.fn(() => void root.removeFromParent()) };
  figures.push(figure);
  return figure;
}
const watching = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/games/world-hold", async (load) => {
  const real = await load<typeof import("@/components/games/world-hold")>();
  const watchWorldHold: typeof real.watchWorldHold = (listener) => {
    const off = real.watchWorldHold(listener);
    watching.count += 1;
    return () => { watching.count -= 1; off(); };
  };
  return { ...real, watchWorldHold };
});
const tellError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: tellError } }));
const rings = vi.hoisted((): number[] => []);
const labelled = vi.hoisted(() => new Set<string>());
const afloat = vi.hoisted((): boolean[] => []);
const yard = vi.hoisted(() => ({ loading: Promise.withResolvers<void>(), isReady: false, loads: 0, disposals: 0 }));
vi.mock("@/components/games/world3d/actors/portrait-figure", () => ({ PortraitFigure: function PortraitFigure() { return buildFigure("portrait"); } }));
vi.mock("@/components/games/world3d/actors/hero-figure", () => ({ HeroFigure: function HeroFigure(...[, , , findGround]: unknown[]) { return { ...buildFigure("hero"), findGround }; }, prepareHero: () => true }));
vi.mock("@/components/games/world3d/actors/model-figure", () => ({ FIRST_LEVEL: 2, ModelFigure: function ModelFigure(_: unknown, { asset, gear }: { asset: { version: number }; gear: unknown }) { return { ...buildFigure(`model-${asset.version}`), gear }; } }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ ActorLabel: class { show() {} place({ key }: { key: string }, _camera: unknown, _size: unknown, isShown: boolean) { if (isShown) labelled.add(key); } remove() {} } }));
vi.mock("@/components/games/world3d/actors/actor-ring", () => ({ ActorRing: class { constructor(_: unknown, radius: number) { rings.push(radius); } mark() {} drape() {} float(isAfloat: boolean) { afloat.push(isAfloat); } dispose() { rings.push(-1); } } }));
vi.mock("@/components/games/world3d/creatures/creature-yard", () => ({
  CreatureYard: class {
    has = () => yard.isReady;
    build = () => (yard.isReady ? buildFigure("creature") : null);
    async load() {
      yard.loads += 1;
      await yard.loading.promise;
      yard.isReady = true;
    }
    dispose() { yard.disposals += 1; }
  },
}));

import { ActorCrew } from "@/components/games/world3d/actors/actor-crew";

const person = { name: "Вовк", tone: "foe", isDown: false, isFighting: false, health: null, conditions: [] } as unknown as WorldPerson;
const PEOPLE = new Map([["creature:1", person]]);
const buildView = (view: Partial<WorldActorView> = {}) => ({ key: "creature:1", at: [0, 0, 0], facing: 0, revision: 1, size: "MEDIUM", mode: "walk", look: null, move: null, ...view }) as unknown as WorldActorView;
const wolf = buildView({ creature: { body: "wolf", dyes: "grey", scale: 1 } as unknown as WorldActorView["creature"] });

function openCrew(view: WorldActorView, settle = async () => {}, thrift = 0, space = {}) {
  const scene = new Group();
  const wake = vi.fn();
  const follow = vi.fn();
  const refreshAround = vi.fn();
  const stage = { nodes: [], waters: { follow }, lamps: { refreshAround }, scene, settle, shared: {}, quality: "high", thrift, cutaway: { isWhole: true, isPointHidden: () => false }, space: { listSurfaces: () => [], listAllSurfaces: () => [], findWaterTop: () => null, ...space } } as unknown as WorldStage;
  const crew = new ActorCrew({ stage, overlay: document.createElement("div"), isCalm: false, wake });
  crew.show([view], PEOPLE, null);
  const readFigure = () => crew.find("creature:1")!.figure as unknown as ReturnType<typeof buildFigure>;
  return { crew, scene, wake, readFigure, follow, refreshAround, stage };
}

it("чари підіймають саму фігуру, а її місце на полі лишається; під кінець вона знов на землі", () => {
  const { crew, readFigure } = openCrew(buildView());
  const step = (seconds: number) => crew.update(seconds, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  const readHeight = () => readFigure().update.mock.lastCall![0].spot.y;
  step(0);
  crew.raise("creature:1", 1, 3);
  step(1.5);
  expect(step(0)).toBe(true);
  expect(readHeight()).toBeGreaterThan(0.8);
  expect(crew.find("creature:1")!.spot.y).toBe(0);
  step(1.5);
  step(0);
  expect(step(0)).toBe(false);
  expect(readHeight()).toBe(0);
});

it("тінь від ліхтарів оновлює той, хто йде, — і де був, і де став, а під час удару — всі", () => {
  const move = { points: [[0, 0, 0], [3000, 0, 0]], durationMs: 1000, ageMs: 0, mode: "walk" } as unknown as WorldActorMove;
  const { crew, refreshAround } = openCrew(buildView({ at: [3000, 0, 0], move }));
  const show = (seconds: number) => {
    const spots: number[] = [];
    refreshAround.mockReset().mockImplementation((spot: Vector3) => spots.push(spot.x));
    crew.update(seconds, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
    return spots;
  };
  show(0.1);
  const [was, now] = show(0.1);
  expect(now).toBeGreaterThan(was);
  expect(show(0.1)[0]).toBe(now);
  const standing = Array.from({ length: 60 }, () => show(0.1).length).slice(20);
  expect(standing.filter((count) => count === 0).length).toBeGreaterThan(35);
  expect(standing).toContain(2);
  crew.find("creature:1")!.holdSeconds = 1;
  expect(show(0.1)).toEqual([3, 3]);
  expect(show(0.1)).toEqual([3, 3]);
});

it("прибрані фігури паузи більше не слухають", () => {
  const before = watching.count;
  const { crew } = openCrew(buildView());
  expect(watching.count).toBe(before + 1);
  crew.dispose();
  expect(watching.count).toBe(before);
});

it("поки світ закрито вікном, стан міняється одразу й без падіння на очах, а хто йшов — уже дійшов", () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
  const health = { current: 9, max: 9 };
  const standing = { ...person, health } as unknown as WorldPerson;
  const down = { ...standing, isDown: true, health: { current: 0, max: 9 } } as unknown as WorldPerson;
  const move = { points: [[0, 0, 0], [6000, 0, 0]], durationMs: 3000, ageMs: 0, mode: "walk" } as unknown as WorldActorMove;
  const walking = buildView({ at: [6000, 0, 0], move });
  const { crew, readFigure } = openCrew(walking);
  const step = () => crew.update(0.1, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  crew.show([walking], new Map([["creature:1", standing]]), null);
  step();
  crew.hold("creature:1");
  crew.show([walking], new Map([["creature:1", down]]), null);
  expect(readFigure().setDown).not.toHaveBeenCalled();
  const release = holdWorld("майстерня");
  expect(readFigure().setDown.mock.calls).toEqual([[true, true]]);
  crew.show([walking], new Map([["creature:1", standing]]), null);
  expect(readFigure().setDown.mock.lastCall).toEqual([false, true]);
  expect(crew.find("creature:1")!.spot.x).toBeLessThan(1);
  clock.mockReturnValue(2000);
  release();
  expect(crew.find("creature:1")!.spot.x).toBeCloseTo(2.2, 1);
  const again = holdWorld("майстерня");
  clock.mockReturnValue(9000);
  again();
  expect([crew.find("creature:1")!.spot.x, crew.find("creature:1")!.walk]).toEqual([6, null]);
  clock.mockRestore();
});

it("фігура, яку прибрали, сховали чи замінили, не лишає тіні від ліхтарів", () => {
  let isHidden = false;
  const { crew, refreshAround, stage } = openCrew(buildView({ at: [3000, 0, 0] }));
  stage.cutaway.isPointHidden = () => isHidden;
  const update = () => crew.update(0.1, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  const countAround = (act: () => void) => { refreshAround.mockClear(); act(); return refreshAround.mock.calls.length; };
  update();
  expect(countAround(update)).toBe(0);
  isHidden = true;
  expect(countAround(update)).toBe(2);
  expect(countAround(update)).toBe(0);
  isHidden = false;
  update();
  const old = crew.find("creature:1")!.figure;
  expect(countAround(() => crew.show([buildView({ at: [3000, 0, 0], revision: 2 })], new Map([["creature:1", { ...person, tone: "ally" }]]), null))).toBe(2);
  expect(crew.find("creature:1")!.figure).not.toBe(old);
  expect(countAround(update)).toBe(2);
  const seen: number[] = [];
  refreshAround.mockImplementation((spot: Vector3) => seen.push(spot.x));
  crew.show([], PEOPLE, null);
  expect(seen).toEqual([3, 3]);
});

it("крізь землю просвічує лише власний герой: союзника, ворога й нічию істоту обрис не видає", () => {
  let hit: { supportId: string } | null = { supportId: "land" };
  const { crew, scene, stage } = openCrew(buildView(), undefined, 0, { findRayHit: () => hit });
  Object.assign(stage, { nodes: [{ id: "land", kind: "terrain" }] });
  Object.assign(stage.cutaway, { isWhole: false, skipRock: (from: unknown) => from, findTopLimit: () => Infinity });
  const countDrawn = () => {
    let count = 0;
    scene.traverseVisible((part) => { if (part instanceof Mesh && part.material.depthFunc === GreaterDepth) count += 1; });
    return count;
  };
  const countShapes = (tone: WorldPerson["tone"]) => {
    crew.show([buildView()], new Map([["creature:1", { ...person, tone }]]), null);
    const { root } = crew.find("creature:1")!.figure;
    if (!root.children.length) root.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
    crew.update(0.1, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
    return countDrawn();
  };
  expect((["foe", "neutral", "ally", "own", "foe", "own"] as const).map(countShapes)).toEqual([0, 0, 0, 1, 0, 1]);
  hit = null;
  expect(countShapes("own")).toBe(0);
  hit = { supportId: "land" };
  expect(countShapes("own")).toBe(1);
  crew.show([], PEOPLE, null);
  expect(countDrawn()).toBe(0);
});

it("розріз ховає чужих на іншому поверсі, а всіх своїх — героїв і керованих істот — ніколи, крім погляду їхніми очима", () => {
  const { crew, stage } = openCrew(buildView());
  stage.cutaway.isPointHidden = () => true;
  const members = [{ heroId: 1, userId: 5 }, { heroId: 2, userId: 5 }, { heroId: 3, userId: 6 }].map((member) => ({ ...member, role: "PLAYER", name: "Герой", lifeState: { kind: "up" }, conditions: { conditions: [] } }));
  const creatures = [{ id: 1, controllerHeroId: 2 }, { id: 2, controllerHeroId: 3 }, { id: 3, controllerHeroId: null }].map((creature) => ({ ...creature, label: "Вовк", borderColor: "green", conditions: { conditions: [] } }));
  const people = listWorldPeople({ myUserId: 5, members, creatures, combat: null } as unknown as GameSessionView);
  const findShown = () => {
    labelled.clear();
    crew.update(0.1, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
    const shown = crew.list().filter(({ figure }) => figure.root.visible).map(({ key }) => key);
    expect(crew.list().filter(({ place }) => place.visible).map(({ key }) => key)).toEqual(shown);
    expect([...labelled]).toEqual(shown);
    return shown;
  };
  crew.show([...people.keys()].map((key) => buildView({ key })), people, null);
  expect(findShown()).toEqual(["creature:1", "hero:1", "hero:2"]);
  crew.hiddenKey = "hero:1";
  expect(findShown()).toEqual(["creature:1", "hero:2"]);
});

it("далека фігура, що зʼявилася з-за розрізу, рухається з першого ж видимого кадру, хоч «Авто» й ощадить", () => {
  const { crew, stage, readFigure } = openCrew(buildView(), undefined, 1);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 0, 30);
  const countUpdates = (isHidden: boolean) => {
    stage.cutaway.isPointHidden = () => isHidden;
    readFigure().update.mockClear();
    crew.update(1 / 60, camera, 0, { width: 100, height: 100 }, new Vector3());
    return readFigure().update.mock.calls.length;
  };
  expect([false, false, true, true, false, false].map(countUpdates)).toEqual([1, 0, 1, 1, 1, 0]);
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

it("у глибокій воді фігура пливе по груди у воді, хоч шлях прокладено пішки", () => {
  const pool = { findWaterTop: () => 0, findSurfaceNear: () => ({ y: -1300, isDeep: true }), findLowestFloor: () => -1700 };
  const { crew, readFigure } = openCrew(buildView({ at: [0, -1300, 0] }), undefined, 0, pool);
  const show = (seconds: number) => crew.update(seconds, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  show(0.1);
  const [{ spot, way }] = readFigure().update.mock.lastCall!;
  expect(way).toBe("swim");
  expect(spot.y).toBeCloseTo(-0.722, 2);
});

it("плавець перед кінцем шляху сповільнює рух тіла, а пішохід — ні", () => {
  const glide = (space: object) => {
    const move = { points: [[0, 0, 0], [6000, 0, 0]], durationMs: 3000, ageMs: 0, mode: "walk" } as unknown as WorldActorMove;
    const { crew, readFigure } = openCrew(buildView({ at: [6000, 0, 0], move }), undefined, 0, space);
    for (let frame = 0; frame < 85; frame += 1) crew.update(1 / 30, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
    const speeds = readFigure().update.mock.calls.map(([{ speed }]) => speed as number);
    return [speeds[30], speeds[84]];
  };
  const [swimming, arriving] = glide({ findWaterTop: () => 1300, findSurfaceNear: () => ({ y: 0, isDeep: true }), findLowestFloor: () => -400 });
  expect(swimming).toBeGreaterThan(1.5);
  expect(arriving).toBeLessThan(0.7);
  expect(glide({})[1]).toBeCloseTo(2, 1);
});

it("кільце плавця спливає на поверхню без стрибка, від нього йдуть кола, а на березі воно знову під ногами", () => {
  let hasWater = true;
  const pool = { findWaterTop: () => (hasWater ? 0 : null), findSurfaceNear: () => ({ y: -1300, isDeep: true }), findLowestFloor: () => -1700 };
  const { crew, follow } = openCrew(buildView({ at: [0, -1300, 0] }), undefined, 0, pool);
  const { place } = crew.find("creature:1")!;
  const rise = () => {
    let largest = 0;
    for (let frame = 0; frame < 60; frame += 1) {
      const before = place.position.y;
      crew.update(1 / 60, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
      largest = Math.max(largest, Math.abs(place.position.y - before));
    }
    return largest;
  };
  place.position.y = -1.3;
  expect(rise()).toBeLessThan(0.25);
  expect(place.position.y).toBe(0);
  expect(afloat.at(-1)).toBe(true);
  expect(follow.mock.lastCall![0]).toMatchObject([{ waterTop: 0, lift: 1.3 }]);
  hasWater = false;
  expect(rise()).toBeLessThan(0.25);
  expect(place.position.y).toBe(-1.3);
  expect(afloat.at(-1)).toBe(false);
  expect(follow.mock.lastCall![0]).toEqual([]);
});

describe("модель істоти", () => {
  beforeEach(() => Object.assign(yard, { loading: Promise.withResolvers<void>(), isReady: false, loads: 0, disposals: 0 }));

  it("замінює портрет, щойно завантажилась, і будить кадр", async () => {
    const { readFigure, wake } = openCrew(wolf);
    const portrait = readFigure();
    expect(portrait.kind).toBe("portrait");
    yard.loading.resolve();
    await vi.waitFor(() => expect(readFigure().kind).toBe("creature"));
    expect(portrait.dispose).toHaveBeenCalledOnce();
    expect(wake).toHaveBeenCalledOnce();
  });

  describe("обрив", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const breakLoad = async (error = new Error("offline")) => {
      const { loading } = yard;
      yard.loading = Promise.withResolvers<void>();
      loading.reject(error);
      await vi.advanceTimersByTimeAsync(0);
    };

    it("поки портрет стоїть, файли просять ще через 5, 20 і 60 с, а після останнього збою — з новим показом", async () => {
      const { crew, readFigure } = openCrew(wolf);
      await vi.waitFor(() => expect(yard.loads).toBe(1));
      for (const [at, pause] of [5_000, 20_000, 60_000].entries()) {
        await breakLoad();
        crew.show([wolf], PEOPLE, null);
        await vi.advanceTimersByTimeAsync(pause - 1);
        expect([yard.loads, readFigure().kind]).toEqual([at + 1, "portrait"]);
        await vi.advanceTimersByTimeAsync(1);
        expect(yard.loads).toBe(at + 2);
      }
      await breakLoad();
      crew.show([wolf], PEOPLE, null);
      await vi.advanceTimersByTimeAsync(0);
      expect(yard.loads).toBe(5);
      yard.loading.resolve();
      await vi.advanceTimersByTimeAsync(0);
      expect(readFigure().kind).toBe("creature");
    });

    it("вихід під час паузи: ні нового завантаження, ні показу", async () => {
      const { crew, wake } = openCrew(wolf);
      await vi.waitFor(() => expect(yard.loads).toBe(1));
      await breakLoad();
      crew.dispose();
      const show = vi.spyOn(crew, "show");
      await vi.advanceTimersByTimeAsync(100_000);
      expect(yard.loads).toBe(1);
      expect(show).not.toHaveBeenCalled();
      expect(wake).not.toHaveBeenCalled();
    });

    it("обірваний код не просять за таймером, а відкрити сторінку наново пропонують один раз", async () => {
      const lost = new Error("Failed to load chunk /_next/static/chunks/a.js from module 1");
      const { crew, readFigure } = openCrew(wolf);
      await vi.waitFor(() => expect(yard.loads).toBe(1));
      await breakLoad(lost);
      await vi.advanceTimersByTimeAsync(100_000);
      expect(yard.loads).toBe(1);
      crew.show([wolf], PEOPLE, null);
      await vi.advanceTimersByTimeAsync(0);
      expect(yard.loads).toBe(2);
      await breakLoad(lost);
      expect(tellError).toHaveBeenCalledTimes(1);
      expect(readFigure().kind).toBe("portrait");
    });
  });

  it("приїхала після виходу зі світу — сцена порожня, двір прибрано", async () => {
    const { crew, scene, wake } = openCrew(wolf);
    await vi.waitFor(() => expect(yard.loads).toBe(1));
    crew.dispose();
    const left = scene.children.length;
    yard.loading.resolve();
    await settle();
    expect(yard.disposals).toBe(1);
    expect(crew.list()).toEqual([]);
    expect(scene.children).toHaveLength(left);
    expect(wake).not.toHaveBeenCalled();
  });

  it("стає на місце лише тоді, коли зібрано її шейдери", async () => {
    const warmth = Promise.withResolvers<void>();
    const warm = vi.fn(() => warmth.promise);
    const { crew, readFigure, wake } = openCrew(wolf, warm);
    yard.loading.resolve();
    await vi.waitFor(() => expect(warm).toHaveBeenCalledOnce());
    expect([readFigure().kind, wake.mock.calls.length]).toEqual(["portrait", 0]);
    crew.show([wolf], PEOPLE, null);
    expect(readFigure().kind).toBe("portrait");
    warmth.resolve();
    await vi.waitFor(() => expect(readFigure().kind).toBe("creature"));
  });

  it("вихід ще до приїзду коду — двір навіть не відкривається", async () => {
    const { crew } = openCrew(wolf);
    crew.dispose();
    await settle();
    expect(yard.loads).toBe(0);
  });
});

it("дика форма міняє розмір тіла: нове кільце й радіус влучання, а повернення відновлює свої", () => {
  rings.length = 0;
  const { crew } = openCrew(buildView());
  const own = crew.find("creature:1")!.radius;
  crew.show([buildView({ size: "LARGE" })], PEOPLE, null);
  const large = crew.find("creature:1")!.radius;
  expect(large).toBeGreaterThan(own);
  crew.show([buildView({ size: "LARGE" })], PEOPLE, null);
  crew.show([buildView()], PEOPLE, null);
  expect(crew.find("creature:1")!.radius).toBe(own);
  expect(rings).toEqual([own, -1, large, -1, own]);
});

it("дика форма скінчилась посеред проходу: тіло вже інше, а шлях доходить до тієї самої цілі", () => {
  const { crew } = openCrew(buildView({ size: "LARGE" }));
  const hero = crew.find("creature:1")!;
  const show = (seconds: number) => crew.update(seconds, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  crew.walkOwn("creature:1", { points: [[0, 0, 0], [6000, 0, 0]], costMm: 6000, durationMs: 2000, supportId: null, actorRev: 2 } as unknown as Parameters<ActorCrew["walkOwn"]>[1], "walk");
  show(1);
  const [large, midway] = [hero.radius, hero.spot.x];
  crew.show([buildView({ at: [6000, 0, 0], revision: 2 })], PEOPLE, null);
  expect(hero.radius).toBeLessThan(large);
  expect(midway).toBeCloseTo(3);
  expect(hero.spot.x).toBe(midway);
  show(0.5);
  expect(hero.spot.x).toBeCloseTo(4.5);
  show(1);
  expect(hero.spot.x).toBeCloseTo(6);
  expect(hero.walk).toBeNull();
});

it("свій герой рушає до відповіді сервера: відповідь не починає прохід заново, а відмова вертає на місце", () => {
  const { crew } = openCrew(buildView());
  const hero = crew.find("creature:1")!;
  const show = (seconds: number) => crew.update(seconds, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  const path = { points: [[0, 0, 0], [7200, 0, 0]] as [number, number, number][], lengthMm: 7200 };
  const takeBack = crew.walkAhead("creature:1", path, "walk");
  show(0.5);
  const midway = hero.spot.x;
  expect(midway).toBeGreaterThan(0);
  takeBack();
  show(0.5);
  expect(hero.spot.x).toBeCloseTo(0);
  expect(hero.walk).toBeNull();
  crew.walkAhead("creature:1", path, "walk");
  show(0.5);
  crew.walkOwn("creature:1", { ...path, costMm: 7200, durationMs: 2000, supportId: null, actorRev: 2 } as unknown as Parameters<ActorCrew["walkOwn"]>[1], "walk");
  show(0);
  expect(hero.spot.x).toBeCloseTo(midway, 1);
  show(3);
  expect(hero.spot.x).toBeCloseTo(7.2);
  expect(hero.walk).toBeNull();
});

describe("завантажена модель", () => {
  const dressed = (version: number, more: Partial<WorldActorView> = {}) => buildView({ model: { assetId: 7, version }, revision: version, ...more });
  function giveStore(crew: ActorCrew) {
    const [ready, waits] = [new Map<number, object>(), new Map<number, PromiseWithResolvers<unknown>>()];
    const load = vi.fn(({ version }: { version: number }) => {
      waits.set(version, waits.get(version) ?? Promise.withResolvers());
      return waits.get(version)!.promise;
    });
    crew.giveModels({ peek: ({ version }: { version: number }) => ready.get(version) ?? null, load } as unknown as ModelStore);
    return { load, fail: (version: number) => waits.get(version)!.reject(new Error("offline")), bring: (version: number, hasMotions = false) => (ready.set(version, { motions: hasMotions ? {} : null }), waits.get(version)!.resolve({ scene: new Group() })) };
  }

  it("стає на місце портрета, а нова версія змінює стару без миготіння", async () => {
    const { crew, readFigure } = openCrew(dressed(1));
    const store = giveStore(crew);
    expect(readFigure().kind).toBe("portrait");
    store.bring(1);
    await vi.waitFor(() => expect(readFigure().kind).toBe("model-1"));
    crew.show([dressed(2)], PEOPLE, null);
    expect(readFigure().kind).toBe("model-1");
    store.bring(2);
    await vi.waitFor(() => expect(readFigure().kind).toBe("model-2"));
    crew.show([buildView({ revision: 3 })], PEOPLE, null);
    expect(readFigure().kind).toBe("portrait");
  });

  it("герой із власною моделлю тримає свою зброю, а модель без рухів чи істота — ні", async () => {
    const wear = (main: string | null) => ({ look: { model: "bard", slots: { main, off: null } } as unknown as WorldActorView["look"] });
    const { crew, readFigure } = openCrew(dressed(1, wear("sword")));
    const readGear = () => (readFigure() as unknown as { gear: unknown }).gear;
    const store = giveStore(crew);
    store.bring(1, true);
    await vi.waitFor(() => expect(readGear()).toEqual({ main: "sword", off: null }));
    const armed = readFigure();
    crew.show([dressed(1, wear("axe"))], PEOPLE, null);
    expect([readGear(), armed.dispose.mock.calls.length]).toEqual([{ main: "axe", off: null }, 1]);
    crew.show([dressed(1)], PEOPLE, null);
    expect(readGear()).toBeNull();
    crew.show([dressed(2, wear("sword"))], PEOPLE, null);
    store.bring(2);
    await vi.waitFor(() => expect(readFigure().kind).toBe("model-2"));
    expect(readGear()).toBeNull();
  });

  it("не завантажилась — лишається портрет без вигляду з бестіарію, а наступний показ пробує ще раз", async () => {
    yard.loads = 0;
    const { crew, readFigure } = openCrew(dressed(1, { creature: wolf.creature }));
    const store = giveStore(crew);
    store.fail(1);
    await settle();
    crew.show([dressed(1, { creature: wolf.creature })], PEOPLE, null);
    expect(readFigure().kind).toBe("portrait");
    expect([store.load.mock.calls.length, yard.loads]).toEqual([2, 0]);
  });
});

describe("модель героя", () => {
  const hero = buildView({ look: { model: "bard" } as unknown as WorldActorView["look"] });
  function openWarming() {
    const warmth = Promise.withResolvers<void>();
    const settle = vi.fn(() => warmth.promise);
    const opened = openCrew(hero, settle);
    opened.crew.giveHeroAssets({} as HeroKit);
    return { ...opened, warmth, settle, countHidden: () => opened.scene.children.filter(({ visible }) => !visible).length };
  }

  it("портрет стоїть, доки збираються шейдери, і гріються вони один раз", async () => {
    const { crew, readFigure, warmth, settle: warm, countHidden } = openWarming();
    crew.show([hero, { ...hero, key: "pers:2" }], new Map([...PEOPLE, ["pers:2", person]]), null);
    expect([readFigure().kind, countHidden()]).toEqual(["portrait", 1]);
    warmth.resolve();
    await vi.waitFor(() => expect(readFigure().kind).toBe("hero"));
    expect((crew.find("pers:2")!.figure as unknown as { kind: string }).kind).toBe("hero");
    expect(warm).toHaveBeenCalledOnce();
  });

  /// Матеріал, що пішов останнім, забирає шейдери: нові герої збирали б їх посеред кадру.
  /// Коли запалюють лампи, збирають шейдери лише того, що є в сцені.
  it("прогрітий герой живе схованим у сцені, доки світ відкритий, і зникає разом із ним", async () => {
    const { crew, scene, readFigure, warmth } = openWarming();
    const first = figures.at(-1)!;
    warmth.resolve();
    await vi.waitFor(() => expect(readFigure().kind).toBe("hero"));
    expect([first.dispose.mock.calls.length, scene.children.includes(first.root), first.root.visible]).toEqual([0, true, false]);
    crew.dispose();
    expect(first.dispose).toHaveBeenCalledOnce();
  });

  it("гріє волосся, навіть коли перший герой голений, і прибирає зразок разом зі світом", async () => {
    const { crew, readFigure, warmth } = openWarming();
    const strands: Mesh[] = [];
    figures.at(-1)!.root.traverse((part) => { if (part instanceof Mesh) strands.push(part); });
    const materials = strands.map(({ material }) => material as Material);
    expect(strands.every(({ castShadow }) => castShadow)).toBe(true);
    expect(materials.map(({ alphaToCoverage, transparent }) => [alphaToCoverage, transparent])).toEqual([[true, false], [true, false]]);
    const drop = vi.fn();
    materials.forEach((material) => material.addEventListener("dispose", drop));
    warmth.resolve();
    await vi.waitFor(() => expect(readFigure().kind).toBe("hero"));
    expect(drop).not.toHaveBeenCalled();
    crew.dispose();
    expect(drop).toHaveBeenCalledTimes(materials.length);
  });

  it("питає про опору двічі: де стояти — без крутого схилу, а де лізти — разом із ним", async () => {
    const space = { listSurfaces: () => [], listAllSurfaces: () => [{ y: 1300 }] };
    const { crew, readFigure } = openCrew(hero, undefined, 0, space);
    crew.giveHeroAssets({} as HeroKit);
    await vi.waitFor(() => expect(readFigure().kind).toBe("hero"));
    const { findGround } = readFigure() as unknown as { findGround: (x: number, y: number, z: number, hasSteep?: boolean) => number };
    expect([findGround(0, 1, 0), findGround(0, 1, 0, true)]).toEqual([1, 1.3]);
  });

  it.each(["герой пішов", "світ закрили"])("%s під час прогріву — невидимої фігури не лишилось", async (reason) => {
    const { crew, scene, warmth, countHidden } = openWarming();
    const first = figures.at(-1)!;
    expect(countHidden()).toBe(1);
    if (reason === "герой пішов") crew.show([], new Map(), null);
    else crew.dispose();
    warmth.resolve();
    await settle();
    crew.dispose();
    expect(first.dispose).toHaveBeenCalledOnce();
    expect([crew.list(), countHidden(), scene.children]).toEqual([[], 0, []]);
  });

  it("шейдери не зібрались — модель однаково стає на місце", async () => {
    const { readFigure, warmth } = openWarming();
    warmth.reject(new Error("context lost"));
    await vi.waitFor(() => expect(readFigure().kind).toBe("hero"));
  });
});

it("збитий з ніг лягає лише після удару, а замінена модель зʼявляється вже лежачи", async () => {
  Object.assign(yard, { loading: Promise.withResolvers<void>(), isReady: false });
  const { crew, readFigure } = openCrew(wolf);
  const portrait = readFigure();
  const knocked = new Map([["creature:1", { ...person, conditions: ["prone"], health: { label: "3/9" } } as unknown as WorldPerson]]);
  crew.hold("creature:1");
  crew.showPeople(knocked);
  expect(portrait.setProne).not.toHaveBeenCalled();
  crew.release("creature:1");
  expect(portrait.setProne).toHaveBeenLastCalledWith(true, false);
  yard.loading.resolve();
  await vi.waitFor(() => expect(readFigure().kind).toBe("creature"));
  expect(readFigure().setProne).toHaveBeenLastCalledWith(true, true);
});

it("хто чекає своєї черги в загоні, стоїть на місці й не перебирає ногами", () => {
  const move = { points: [[0, 0, 0], [3000, 0, 0]], durationMs: 1000, ageMs: -500, mode: "walk" } as unknown as WorldActorMove;
  const { crew, readFigure } = openCrew(buildView({ at: [3000, 0, 0], move }));
  const step = (seconds: number) => crew.update(seconds, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  const readBearing = () => readFigure().update.mock.lastCall![0] as { spot: Vector3; speed: number };
  expect(step(0.3)).toBe(true);
  expect([readBearing().spot.x, readBearing().speed]).toEqual([0, 0]);
  step(0.7);
  expect(readBearing().spot.x).toBeCloseTo(1.5, 1);
  expect(readBearing().speed).toBeCloseTo(3, 1);
});

it("чужий хід, що прийшов із запізненням, грається з початку, а давній — доганяється", () => {
  const move = (ageMs: number) => ({ points: [[0, 0, 0], [3000, 0, 0]], durationMs: 1000, ageMs, mode: "walk" }) as unknown as WorldActorMove;
  const findX = (ageMs: number) => {
    const { crew } = openCrew(buildView());
    crew.show([buildView({ revision: 2, at: [3000, 0, 0], move: move(ageMs) })], PEOPLE, null);
    crew.update(0, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
    return crew.find("creature:1")!.spot.x;
  };
  expect(findX(1500)).toBe(0);
  expect(findX(5000)).toBe(3);
});

it("фігура знає, наскільки широкий той, кого вона бʼє", () => {
  const { crew, readFigure } = openCrew(buildView());
  const target = new Vector3(0, 1, 2);
  crew.act("creature:1", "slash", target, 1.5);
  crew.update(0.1, new PerspectiveCamera(), 0, { width: 100, height: 100 }, new Vector3());
  expect(readFigure().update.mock.calls.at(-1)?.[0]).toMatchObject({ lookAt: target, lookRadius: 1.5 });
});

it("постріл повертає мить, коли відпускають тятиву, — нею заміряно рух самої фігури", () => {
  const { crew, readFigure } = openCrew(buildView());
  readFigure().play.mockReturnValue(0.4);
  expect(crew.act("creature:1", "shoot", null)).toBe(0.4);
  expect(readFigure().play).toHaveBeenCalledWith("shoot");
});

describe("ощадність «Авто» на далеких фігурах", () => {
  const FRAME = 1 / 60;
  const playSecond = (thrift: number, meters: number, view = buildView()) => {
    const { crew, readFigure } = openCrew(view, undefined, thrift);
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, meters);
    for (let frame = 0; frame < 60; frame += 1) crew.update(FRAME, camera, 0, { width: 100, height: 100 }, new Vector3());
    const { calls } = readFigure().update.mock;
    return { count: calls.length, seconds: calls.reduce((sum, [, , seconds]) => sum + (seconds as number), 0) };
  };

  it("далекі рухаються рідше, але так само швидко; перший кадр малюється одразу", () => {
    const { count, seconds } = playSecond(1, 20);
    expect(count).toBeLessThan(18);
    expect(Math.abs(seconds - 1)).toBeLessThan(1 / 14);
  });

  it("близькі, ті, що йдуть, і всі без ощадності — щокадру", () => {
    const move = { points: [[0, 0, 0], [3000, 0, 0]], durationMs: 4000, ageMs: 0, mode: "walk" } as unknown as WorldActorMove;
    expect([playSecond(1, 6), playSecond(0, 20), playSecond(2, 20, buildView({ at: [3000, 0, 0], move }))].map(({ count }) => count)).toEqual([60, 60, 60]);
  });
});

describe("хто тримає свою будівлю відкритою", () => {
  const [own, ally, foe] = ["hero:1", "hero:2", "creature:3"];
  const toneOf = (key: string) => (key === own ? "own" : key === ally ? "ally" : "foe");
  const people = new Map([own, ally, foe].map((key) => [key, { ...PEOPLE.get("creature:1")!, tone: toneOf(key), isMine: key === own } as WorldPerson]));
  const camera = new PerspectiveCamera(90, 1, 0.1, 100);
  const openTrio = (isMaster: boolean, turnKey: string | null = null) => {
    const { crew, stage } = openCrew(buildView());
    Object.assign(stage, { isMaster });
    crew.show([own, ally, foe].map((key) => buildView({ key, at: [0, 0, 0] })), people, turnKey);
    return (selectedKey: string | null = null, x = 0) => {
      crew.mark({ selectedKey });
      camera.position.set(x, 0.5, 10);
      camera.updateMatrixWorld();
      return crew.listLeaders(camera).map(({ key }) => key);
    };
  };

  it("гравцеві — свій герой і той, чий хід, а чужий вибір нічого не міняє", () => {
    expect(openTrio(false)()).toEqual([own]);
    expect(openTrio(false)(foe)).toEqual([own]);
    expect(openTrio(false, foe)()).toEqual([own, foe]);
  });

  it("майстрові — лише його вибір або чийсь хід", () => {
    expect(openTrio(true)()).toEqual([]);
    expect(openTrio(true)(foe)).toEqual([foe]);
    expect(openTrio(true, ally)(foe)).toEqual([foe, ally]);
  });

  it("на краю кадру не блимає: вийти треба далі, ніж повернутися", () => {
    const list = openTrio(false);
    expect([0, 10.5, 11.5, 10.5, 9].map((x) => list(null, x).length)).toEqual([1, 1, 0, 0, 1]);
  });
});
