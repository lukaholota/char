// @vitest-environment jsdom
import { Group, Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActorCrew, CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { WorldAim } from "@/components/games/world3d/session/world-aim";
import { WorldHands } from "@/components/games/world3d/session/world-hands";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { Picked } from "@/components/games/world3d/session/world-picker";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { useAreaCastStore, type AreaCast } from "@/lib/components/game/area-cast";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import type { WorldCue } from "@/rules/world3d/cue";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findDirection } from "@/rules/world3d/volumes";
import type { ZoneView } from "@/rules/world3d/zones";

vi.mock("@/components/games/world3d/aim-volume", () => ({ AimVolume: class { root = new Group(); guides = new Group(); show() {} hide() {} update() {} dispose() {} } }));
vi.mock("@/components/games/world3d/session/world-navigator", () => ({ findSpotMm: ({ view }: CrewActor) => view.at }));

const feet = (x: number, z = 0, y = 0): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const buildActor = (key: string, at: Vec3Mm) => ({ key, view: { at, size: "MEDIUM" }, person: { name: key, tone: "own", creatureId: null, persId: Number(key.slice(5)) } }) as unknown as CrewActor;
const buildCast = (name: string, shape: "line" | "cone", sizeFeet: number): AreaCast => ({
  sessionId: 1, area: { name, shape, sizeFeet }, isPlaced: true,
  roll: { title: name, actions: [{ key: "damage", label: "Шкода", count: 8, sides: 6, bonus: 0, isD20: false }], targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: name, level: 3, ruleset: "RULES_2014" } } },
});
const LINE = buildCast("Lightning Bolt", "line", 100);
const CONE = buildCast("Cone of Cold", "cone", 60);
/// Сходи від 20 до 40 футів ведуть на 20 футів угору, далі майданчик; за −20 футів — рів під стіною.
const findFloor = (x: number) => (x < toMm(-20) ? -toMm(15) : Math.min(toMm(20), Math.max(0, x - toMm(20))));
const space = { isRayClear: () => true, listSurfaces: (x: number) => [{ y: findFloor(x) }], findSurfaceNear: ([x]: Vec3Mm) => ({ y: findFloor(x) }), findLowestFloor: () => 0, slits: [] };
const stage = { shared: {}, scene: new Scene(), space, rig: { want: { yaw: 0 } }, cutaway: { highlight: () => {} } } as unknown as WorldStage;

function openAim(cast: AreaCast, others: CrewActor[], { isGm = false, first = feet(0, 13, 3) } = {}) {
  const caster = buildActor("hero:1", feet(0));
  const people = [caster, ...others];
  const aim = new WorldAim({ stage, sceneId: 3, listActors: () => people, readScene: () => ({ zones: [], turnKey: null, isGm }), onCard: () => {} });
  useAreaCastStore.setState({ cast });
  aim.start(cast, caster, first);
  const under: { picked: Picked[]; point: Vec3Mm } = { picked: [], point: feet(0) };
  const hands = new WorldHands({
    aim, stage, hud: createWorldHudStore(), host: document.body, overlay: document.createElement("div"), crew: { list: () => people, find: (key: string | null) => people.find((actor) => actor.key === key) ?? null, mark: () => {} } as unknown as ActorCrew,
    picker: { listAll: () => under.picked, findPoint: () => under.point }, sync: { document: { nodes: [] }, snapshot: null }, navigator: {},
    findOwnKey: () => "hero:1", listThings: () => [], readSize: () => ({ width: 800, height: 600 }),
  } as unknown as ConstructorParameters<typeof WorldHands>[0]);
  const listHit = () => people.filter(({ key }) => aim.has(key)).map(({ key }) => key);
  const readVolume = () => {
    aim.confirm();
    const { rollContext } = useDiceUIStore.getState();
    return { ...(rollContext as unknown as { worldCue: WorldCue }).worldCue.volume!, persIds: rollContext?.areaTargets?.persIds };
  };
  return { aim, hands, under, listHit, readVolume };
}

beforeEach(() => { useDiceUIStore.getState().close(); });
afterEach(() => { useAreaCastStore.setState({ cast: null }); useDiceUIStore.getState().close(); });

describe("закритий без кидка приціл у світі повертає витрачене раз", () => {
  const spending = { giveBack: vi.fn(), keep: vi.fn() };
  beforeEach(() => vi.clearAllMocks());

  it("Escape закриває зону, а потім вибір цілі", () => {
    const { hands } = openAim({ ...LINE, spending }, []);
    hands.press("Escape");
    hands.press("Escape");
    expect(spending.giveBack).toHaveBeenCalledTimes(1);

    useMapTargetingStore.setState({ targeting: { sessionId: 1, blessing: { title: "Благословення" }, maxPicks: 3, picks: [], spending } });
    hands.press("Escape");
    hands.press("Escape");
    expect(useMapTargetingStore.getState().targeting).toBeNull();
    expect(spending.giveBack).toHaveBeenCalledTimes(2);
  });

  it("рух зони, що вже стоїть, заступає приціл нової", () => {
    const { aim, hands } = openAim({ ...LINE, spending }, []);
    hands.startZoneMove({ id: 5, spell: "moonbeam", name: "Місячний промінь", ruleset: "RULES_2014", volume: { shape: "cylinder", origin: feet(80), sizeFeet: 5, heightFeet: 40 }, anchorKey: null, ownerKey: "hero:1" } as unknown as ZoneView, []);
    expect(spending.giveBack).toHaveBeenCalledTimes(1);
    expect(useAreaCastStore.getState().cast).toBeNull();
    expect(aim.cast?.area.name).toBe("Місячний промінь");
  });
});

describe("вісь лінії й конуса", () => {
  const row = [buildActor("hero:2", feet(0, 20)), buildActor("hero:3", feet(0, 55))];

  it.each([["лінія", LINE], ["конус", CONE]] as const)("%s: двох у ряд на рівному зачеплено обох, хоч куди в ряду торкнутися", (_, cast) => {
    for (const isGm of [false, true]) for (const z of [8, 20, 37, 55]) {
      const { aim, listHit, readVolume } = openAim(cast, row, { isGm });
      aim.place(feet(0, z));
      expect(listHit()).toEqual(["hero:2", "hero:3"]);
      expect(readVolume()).toMatchObject({ pitch: 0, sizeFeet: cast.area.sizeFeet, persIds: [2, 3] });
    }
  });

  it("ще до дотику вісь рівна", () => {
    const { listHit, readVolume } = openAim(LINE, row);
    expect(listHit()).toEqual(["hero:2", "hero:3"]);
    expect(readVolume().pitch).toBe(0);
  });

  it("на сходах і під стіною нахил лишається, а довжина не росте", () => {
    for (const cast of [LINE, CONE]) for (const [x, y] of [[34, 14], [-30, -15]]) {
      const { aim, listHit, readVolume } = openAim(cast, [buildActor("hero:2", feet(x, 0, y))]);
      aim.place(feet(x, 0, y));
      expect(listHit()).toEqual(["hero:2"]);
      const { yaw, pitch, sizeFeet } = readVolume();
      const [dx, dy] = findDirection(yaw, pitch);
      expect(dy / Math.abs(dx)).toBeCloseTo(y / Math.abs(x), 2);
      expect(sizeFeet).toBe(cast.area.sizeFeet);
    }
  });

  it("далі за межу лінія й конус не сягають", () => {
    for (const [cast, near, far] of [[LINE, 98, 104], [CONE, 58, 64]] as const) {
      const { aim, listHit } = openAim(cast, [buildActor("hero:2", feet(0, near)), buildActor("hero:3", feet(0, far))]);
      aim.place(feet(0, 200));
      expect(listHit()).toEqual(["hero:2"]);
    }
  });

  it("власна «Висота» перемагає, а повернута на нуль — знову груди", () => {
    const { aim, readVolume } = openAim(LINE, row);
    aim.place(feet(0, 20));
    aim.lift(1);
    aim.lift(-1);
    aim.lift(-1);
    const { origin, pitch } = readVolume();
    expect(pitch).toBeCloseTo((Math.atan2(-toMm(5) - origin[1], toMm(20)) * 180) / Math.PI, 1);
    const high = openAim(LINE, row);
    high.aim.place(feet(0, 20));
    high.aim.lift(1);
    expect(high.readVolume().pitch).toBeCloseTo((Math.atan2(toMm(5) - origin[1], toMm(20)) * 180) / Math.PI, 1);
    const again = openAim(LINE, row);
    again.aim.place(feet(0, 20));
    again.aim.lift(1);
    again.aim.lift(-1);
    expect(again.readVolume().pitch).toBe(0);
  });

  it("точка на стіні лишається точкою на стіні", () => {
    const { aim, readVolume } = openAim(LINE, row);
    aim.place(feet(0, 20, 12));
    const { origin, pitch } = readVolume();
    expect(pitch).toBeCloseTo((Math.atan2(toMm(12) - origin[1], toMm(20)) * 180) / Math.PI, 1);
  });

  it("дотик, курсор і стрілки до істоти в повітрі дають ту саму вісь у її груди", () => {
    const flyer = buildActor("hero:2", feet(0, 30, 15));
    const spot = { x: 1, y: 1 };
    const volumes = [
      ({ hands }) => hands.tap(spot),
      ({ hands, aim }) => { hands.hover(spot); hands.update(1); aim.lift(0); },
    ].map((point: (opened: ReturnType<typeof openAim>) => void) => {
      const opened = openAim(LINE, [flyer]);
      Object.assign(opened.under, { picked: [{ kind: "actor", key: "hero:2", share: 0.1, gapPx: 0 }], point: feet(9, 60) });
      point(opened);
      expect(opened.listHit()).toEqual(["hero:2"]);
      return opened.readVolume();
    });
    expect(volumes[1]).toEqual(volumes[0]);
    expect(volumes[0].yaw).toBe(0);
    expect(Math.tan((volumes[0].pitch! * Math.PI) / 180)).toBeCloseTo(15 / 30, 2);
  });

  it("стрілки ведуть точку по підлозі, а на істоті — в її груди", () => {
    const { aim, listHit, readVolume } = openAim(LINE, [buildActor("hero:2", feet(34, 0, 14))], { first: feet(4) });
    for (let step = 0; step < 6; step += 1) aim.shift(toMm(5), 0);
    expect(listHit()).toEqual(["hero:2"]);
    expect(Math.tan((readVolume().pitch! * Math.PI) / 180)).toBeCloseTo(14 / 34, 2);
  });

  it("дотик до себе напрямку на себе не ставить", () => {
    const { hands, under, readVolume } = openAim(LINE, row);
    Object.assign(under, { picked: [{ kind: "actor", key: "hero:1", share: 0.1, gapPx: 0 }], point: feet(-10) });
    hands.tap({ x: 1, y: 1 });
    expect(readVolume().yaw).toBe(-90);
  });
});
