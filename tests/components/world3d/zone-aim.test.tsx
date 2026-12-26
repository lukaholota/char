// @vitest-environment jsdom
import { Group, Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrewActor } from "@/components/games/world3d/actors/actor-crew";
import type { AimCard } from "@/components/games/world3d/session/world-hud-store";
import { WorldAim } from "@/components/games/world3d/session/world-aim";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { useAreaCastStore, type AreaCast } from "@/lib/components/game/area-cast";
import { findZoneRoll, releaseZone, useZoneOrderStore } from "@/lib/components/game/zone-orders";
import { useDiceUIStore, type DiceRollContext } from "@/lib/stores/diceUIStore";
import { showSheetPers } from "@/lib/stores/sheetPersStore";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ZoneView } from "@/rules/world3d/zones";

vi.mock("@/components/games/world3d/aim-volume", () => ({ AimVolume: class { root = new Group(); guides = new Group(); show() {} hide() {} update() {} dispose() {} } }));
vi.mock("@/components/games/world3d/session/world-navigator", () => ({ findSpotMm: ({ view }: CrewActor) => view.at }));

const feet = (x: number, z = 0): Vec3Mm => [toMm(x), 0, toMm(z)];
const actor = (key: string, at: Vec3Mm) => ({ key, view: { at, size: "MEDIUM" }, person: { name: key, tone: "own", creatureId: null, persId: 7 } }) as unknown as CrewActor;
const caster = actor("hero:1", feet(0));
const fog: AreaCast = { sessionId: 1, roll: { title: "Туманна хмара", actions: [], spell: { engName: "Fog Cloud", level: 0, ruleset: "RULES_2014" } }, area: { name: "Туманна хмара", shape: "circle", sizeFeet: 20 }, isPlaced: true };
const fireRoll: DiceRollContext = { title: "Стіна вогню", actions: [{ key: "damage", label: "Шкода", count: 5, sides: 8, bonus: 0, isD20: false }], targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: "Wall of Fire", level: 4, ruleset: "RULES_2014" } } };
const fire: AreaCast = { sessionId: 1, roll: fireRoll, area: { name: "Стіна вогню", shape: "line", sizeFeet: 60 }, isPlaced: true };

let card: AimCard | null = null;
type SceneFacts = ReturnType<ConstructorParameters<typeof WorldAim>[0]["readScene"]>;
let scene: SceneFacts;
let isClear = true;
function openAim(cast: AreaCast, by: CrewActor | null = caster, first = feet(10)) {
  const space = { isRayClear: () => isClear, listSurfaces: () => [{ y: 0 }], findSurfaceNear: () => ({ y: 0 }), findLowestFloor: () => 0, slits: [] };
  const aim = new WorldAim({ stage: { shared: {}, scene: new Scene(), space } as unknown as WorldStage, sceneId: 3, listActors: () => (by ? [by] : []), readScene: () => scene, onCard: (next) => { card = next; } });
  useAreaCastStore.setState({ cast });
  aim.start(cast, by, first);
  return aim;
}

const takeZoneOrders = () => {
  const { queue } = useZoneOrderStore.getState();
  useZoneOrderStore.setState({ queue: [] });
  return queue;
};

beforeEach(() => { [card, isClear, scene] = [null, true, { zones: [], turnKey: null, isGm: false }]; takeZoneOrders(); });
afterEach(() => { useAreaCastStore.setState({ cast: null }); useDiceUIStore.getState().close(); });

describe("зона з прицілу", () => {
  it("без кидка стає одразу, лотка не відкриває", () => {
    const aim = openAim(fog);
    aim.place(feet(40));
    aim.confirm();
    expect(takeZoneOrders()).toMatchObject([{ sceneId: 3, actorKey: "hero:1", spell: "fog-cloud", rollKey: null, volume: { shape: "sphere", origin: feet(40), sizeFeet: 20 } }]);
    expect(useDiceUIStore.getState().isOpen).toBe(false);
    expect(useAreaCastStore.getState().cast).toBeNull();
    expect(card).toBeNull();
  });

  it("закрита без кидка повертає витрачене раз, а поставлена чи кинута — ні", () => {
    const queuedAtKeep: number[] = [];
    const spending = { giveBack: vi.fn(), keep: vi.fn(() => queuedAtKeep.push(useZoneOrderStore.getState().queue.length)) };
    const closed = openAim({ ...fog, spending });
    closed.cancel();
    closed.cancel();
    expect(spending.giveBack).toHaveBeenCalledTimes(1);

    for (const cast of [fog, fire]) {
      const placed = openAim({ ...cast, spending });
      placed.place(feet(40));
      placed.confirm();
      placed.confirm();
      placed.cancel();
      expect(useAreaCastStore.getState().cast).toBeNull();
    }
    expect(spending.giveBack).toHaveBeenCalledTimes(1);
    expect(spending.keep).toHaveBeenCalledTimes(2);
    expect(queuedAtKeep[0], "концентрацію починають до наказу поставити зону").toBe(0);
    takeZoneOrders();
  });

  it("зону, що вже стоїть, веде тим самим прицілом і міряє від її місця", () => {
    const moon = { id: 5, spell: "moonbeam", name: "Місячний промінь", ruleset: "RULES_2014", volume: { shape: "cylinder", origin: feet(80), sizeFeet: 5, heightFeet: 40 }, anchorKey: null, ownerKey: "hero:1" } as unknown as ZoneView;
    const aim = openAim(fog);
    aim.cancel();
    const goals: Vec3Mm[] = [];
    aim.startMove({ zone: moon, others: [], onMove: (goal) => goals.push(goal) }, caster);
    aim.place(feet(150));
    expect(card).toMatchObject({ moveFeet: 60, obstacle: "Задалеко: за раз 60 фт" });
    aim.confirm();
    expect(goals).toEqual([]);
    aim.place(feet(80));
    for (let step = 0; step < 3; step += 1) aim.lift(-1);
    expect(card).toMatchObject({ obstacle: "Тут край світу або глибина під землею" });
    aim.confirm();
    expect(goals).toEqual([]);
    for (let step = 0; step < 3; step += 1) aim.lift(1);
    aim.place(feet(130));
    expect(card).toMatchObject({ obstacle: null, distanceMm: expect.closeTo(toMm(50), -2) });
    aim.confirm();
    expect([goals, card, takeZoneOrders()]).toEqual([[feet(130)], null, []]);
  });

  it("хмару, яку жене від заклинача, одразу ставить на крок далі", () => {
    const killer = { id: 6, spell: "cloudkill", name: "Хмара смерті", ruleset: "RULES_2014", volume: { shape: "sphere", origin: feet(40), sizeFeet: 20 }, anchorKey: null, ownerKey: "hero:1" } as unknown as ZoneView;
    const aim = openAim(fog);
    const goals: Vec3Mm[] = [];
    aim.startMove({ zone: killer, others: [], onMove: (goal) => goals.push(goal) }, caster);
    expect(card).toMatchObject({ isPlaced: true, obstacle: null, moveFeet: 10 });
    aim.confirm();
    expect(goals).toEqual([feet(50)]);
  });

  it("журнал пише лише лист того, хто чаклує", () => {
    for (const [persId, entry] of [[7, { engName: "Fog Cloud", name: "Туманна хмара", ruleset: "RULES_2014" }], [8, undefined]] as const) {
      const closeSheet = showSheetPers({ persId, name: "Герой" });
      openAim(fog).confirm();
      closeSheet();
      expect(takeZoneOrders()[0].entry).toEqual(entry);
    }
  });

  it("без заклинача з відкритим листом каже, що цього героя немає у світі", () => {
    const closeSheet = showSheetPers({ persId: 9, name: "Герой" });
    openAim(fog, null);
    closeSheet();
    expect(card?.obstacle).toBe("Героя з цього листа немає у світі");
  });

  it("задалеко чи без заклинача не підтверджується й каже чому", () => {
    const far = openAim(fog);
    far.place(feet(200));
    expect(card?.obstacle).toBe("Задалеко: дальність 120 фт");
    far.confirm();
    expect(takeZoneOrders()).toEqual([]);
    expect(far.cast).not.toBeNull();

    openAim(fog, null).place(feet(10));
    expect(card?.obstacle).toContain("хто чаклує");
  });

  it("з кидком чекає, доки він дійде до журналу, і бере його ключ", () => {
    const aim = openAim(fire);
    aim.place(feet(10));
    expect(card).toMatchObject({ isPlaced: false, wall: { points: 1, isRound: false } });
    aim.place(feet(30));
    expect(card).toMatchObject({ isPlaced: true, wall: { points: 2, leftMm: toMm(40) } });
    aim.confirm();
    expect(takeZoneOrders()).toEqual([]);
    const { rollContext } = useDiceUIStore.getState();
    expect(rollContext).toMatchObject({ autoRollKey: "damage", worldCue: { spell: "Wall of Fire", volume: { shape: "wall", points: [feet(10), feet(30)] } } });
    releaseZone({ shape: "sphere", origin: feet(0), sizeFeet: 20 }, "other");
    expect(takeZoneOrders()).toEqual([]);
    releaseZone(rollContext!.worldCue!.volume!, "key-1");
    releaseZone(rollContext!.worldCue!.volume!, "key-2");
    expect(takeZoneOrders()).toMatchObject([{ spell: "wall-of-fire", rollKey: "key-1" }]);
    expect(findZoneRoll("wall-of-fire")).toBe(fireRoll);
  });

  it("стіна, якої торкнулися на фасаді, стоїть на землі під ним, а не висить", () => {
    const aim = openAim(fire);
    aim.place([toMm(10), 3500, 0]);
    aim.hover([toMm(30), 2000, 0]);
    aim.place([toMm(30), 3000, 0]);
    aim.confirm();
    expect(useDiceUIStore.getState().rollContext).toMatchObject({ worldCue: { volume: { points: [feet(10), feet(30)] } } });
  });

  it("сам ряткидок без жодної цілі кинути нікому, але зона стає", () => {
    const web: AreaCast = { ...fog, roll: { title: "Павутиння", actions: [], targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: "Web", level: 2, ruleset: "RULES_2014" } } }, area: { name: "Павутиння", shape: "square", sizeFeet: 20 } };
    const aim = openAim(web);
    aim.place(feet(40));
    aim.confirm();
    expect(takeZoneOrders()).toMatchObject([{ spell: "web", rollKey: null }]);
  });

  it("звичайне заклинання з областю зони не лишає", () => {
    const ball: AreaCast = { ...fire, roll: { ...fireRoll, targetSave: { ...fireRoll.targetSave!, spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" } } }, area: { name: "Вогняна куля", shape: "circle", sizeFeet: 20 } };
    const aim = openAim(ball);
    aim.place(feet(400));
    expect(card).toMatchObject({ obstacle: null, wall: null });
    aim.confirm();
    releaseZone(useDiceUIStore.getState().rollContext!.worldCue!.volume!, "key");
    expect(takeZoneOrders()).toEqual([]);
  });

  it("куля навколо заклинача стоїть одразу, а конус чекає напрямку", () => {
    const cast = (engName: string, shape: "circle" | "cone", sizeFeet: number): AreaCast => ({ ...fire, roll: { ...fireRoll, targetSave: { ...fireRoll.targetSave!, spell: { engName, level: 5, ruleset: "RULES_2014" } } }, area: { name: engName, shape, sizeFeet } });
    const wave = openAim(cast("Destructive Wave", "circle", 30));
    expect(card).toMatchObject({ isPlaced: true, obstacle: null });
    wave.confirm();
    expect(useDiceUIStore.getState().rollContext?.worldCue?.volume).toMatchObject({ shape: "sphere", origin: [0, expect.any(Number), 0], sizeFeet: 30 });
    openAim(cast("Destructive Wave", "circle", 30), null);
    expect(card).toMatchObject({ isPlaced: false });
    openAim(cast("Cone of Cold", "cone", 60));
    expect(card).toMatchObject({ isPlaced: false });
  });

  it("за перешкодою гравця спиняє з поясненням, а майстра лише попереджає", () => {
    isClear = false;
    const aim = openAim(fog);
    aim.place(feet(40));
    expect(card).toMatchObject({ obstacle: "Між заклиначем і цим місцем суцільна перешкода", warning: null });
    aim.confirm();
    expect(takeZoneOrders()).toEqual([]);
    scene = { ...scene, isGm: true };
    aim.place(feet(40));
    expect(card).toMatchObject({ obstacle: null, warning: "Між заклиначем і цим місцем суцільна перешкода" });
    aim.confirm();
    expect(takeZoneOrders()).toHaveLength(1);
  });

  it("не у свій хід гравець зони не ставить, майстер — ставить", () => {
    scene = { ...scene, turnKey: "hero:2" };
    const aim = openAim(fog);
    aim.place(feet(40));
    expect(card).toMatchObject({ obstacle: "Зону ставлять і рухають у свій хід" });
    aim.confirm();
    expect(takeZoneOrders()).toEqual([]);
    scene = { ...scene, isGm: true };
    aim.confirm();
    expect(takeZoneOrders()).toHaveLength(1);
  });

  it("стіна вогню зберігає обраний бік", () => {
    const sides = (["far", "near"] as const).map((key) => {
      const aim = openAim(fire, actor("hero:1", feet(20, -20)), feet(10));
      aim.place(feet(10));
      aim.place(feet(30));
      aim.pickSide(key);
      expect(card?.wall).toMatchObject({ sideKey: key, sides: [{ name: "Від заклинача" }, { name: "До заклинача" }] });
      aim.confirm();
      return useDiceUIStore.getState().rollContext?.worldCue?.volume?.side;
    });
    expect([...sides].sort()).toEqual([-1, 1]);
  });
});
