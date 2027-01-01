// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdWorld } from "@/components/games/world-hold";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { openStaging } from "@/components/games/world3d/staging/open-staging";
import { addGameEvents, resetLiveSession, setConnectionStatus } from "@/lib/components/game/game-session-live-store";
import { EMPTY_GAME_ROLL } from "@/rules/game-roll";
import type { GameRollEventView } from "@/server/db/game-roll-events";

const watching = vi.hoisted(() => ({ count: 0 }));
const floated = vi.hoisted((): string[][] => []);
vi.mock("@/components/games/world-hold", async (load) => {
  const real = await load<typeof import("@/components/games/world-hold")>();
  const watchWorldHold: typeof real.watchWorldHold = (listener) => {
    const off = real.watchWorldHold(listener);
    watching.count += 1;
    return () => { watching.count -= 1; off(); };
  };
  return { ...real, watchWorldHold };
});
vi.mock("@/components/games/world3d/staging/float-text", () => ({ FloatText: class { show(_: unknown, notes: string[]) { floated.push(notes); } update = () => false; clear() {} } }));

const SESSION = 7;
const hero = { key: "hero:1", spot: new Vector3(), radius: 0.4, figure: { height: 1.7 }, view: { look: null }, person: { isDown: false, persId: 11 }, walk: null };
const goblin = { key: "creature:9", spot: new Vector3(1.5, 0, 0), radius: 0.4, figure: { height: 1 }, view: { look: null }, person: { isDown: false, creatureId: 9 }, walk: null };
const view = { creatures: [{ id: 9, ruleset: "RULES_2014" }], combat: null, members: [{ role: "PLAYER", persId: 11, persName: "Каель", userId: 3, heroId: 1 }] };

const buildCast = (seq: number, spell: string) =>
  ({ seq, authorUserId: 3, persName: "Каель", source: "CHARACTER", label: spell, roll: { ...EMPTY_GAME_ROLL, worldCue: { sceneId: 1, from: null, spell, volume: null, ruleset: "RULES_2014" } }, total: 0, kind: null, target: null, saves: null, heroTarget: null }) as unknown as GameRollEventView;

const buildGoblinRoll = (seq: number, kind: "attack" | "damage") =>
  ({ ...buildCast(seq, ""), authorUserId: 1, source: "CREATURE", fromCreatureId: 9, roll: { ...EMPTY_GAME_ROLL, total: 5 }, heroTarget: { persId: 11, name: "Каель", kind, isHit: true, damage: kind === "damage" ? 5 : null, damageDefenses: [] } }) as unknown as GameRollEventView;

const buildSmite = (seq: number) => {
  const roll = buildGoblinRoll(seq, "damage");
  return { ...roll, roll: { ...roll.roll!, worldCue: buildCast(seq, "Searing Smite").roll!.worldCue } } as GameRollEventView;
};

function openScene(isReady = () => true) {
  const [cancelEffect, cancelSound] = [vi.fn(), vi.fn()];
  const play = vi.fn((_: { spell: string | null }) => ({ impact: 0.1, end: 7, targetImpacts: {}, cancel: cancelEffect }));
  const playSound = vi.fn(() => cancelSound);
  const crew = { act: vi.fn((_key: string, _act: string) => 0), findContact: () => 0, hold: vi.fn(), release: vi.fn(), strike: vi.fn(), list: () => [hero, goblin], find: (key: string | null) => [hero, goblin].find((actor) => actor.key === key) ?? null };
  const staging = openStaging({ world: { sceneId: 1 }, stage: {}, crew, effects: { play, isReady, prepare: () => ({ windup: 0, impact: 0, sounds: [{ name: "whoosh", delay: 0 }] }) }, sound: { play: playSound }, readView: () => view, wake: vi.fn(), overlay: document.createElement("div") } as unknown as WorldContext);
  const playOut = () => {
    for (let step = 0; step < 200; step += 1) staging.update!(0.1);
    return play.mock.calls.map(([cue]) => cue.spell);
  };
  return { staging, playOut, play, crew, cancelEffect, cancelSound, playSound };
}

beforeEach(() => resetLiveSession(SESSION));
afterEach(() => { resetLiveSession(null); vi.restoreAllMocks(); floated.length = 0; });

describe("черга показів", () => {
  it("історія, що дійшла вже після входу в 3D, не програється; нове заклинання — так", () => {
    const { staging, playOut } = openScene();
    addGameEvents(SESSION, [buildCast(1, "Light")]);
    addGameEvents(SESSION, [buildCast(2, "Misty Step")]);
    setConnectionStatus(SESSION, "live");
    expect(playOut()).toEqual([]);
    addGameEvents(SESSION, [buildCast(3, "Shield")]);
    expect(playOut()).toEqual(["shield"]);
    staging.dispose();
  });

  it("вхід у 3D за готового журналу теж показує лише нове", () => {
    addGameEvents(SESSION, [buildCast(4, "Light")]);
    setConnectionStatus(SESSION, "live");
    const { staging, playOut } = openScene();
    addGameEvents(SESSION, [buildCast(5, "Shield")]);
    expect(playOut()).toEqual(["shield"]);
    staging.dispose();
  });

  const listActs = (crew: { act: { mock: { calls: unknown[][] } } }) => crew.act.mock.calls.map(([key, act]) => `${key} ${act}`);

  it("влучання чекає шкоду й грає з нею одним ударом", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut, crew } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(2, "attack")]);
    expect(playOut()).toEqual([]);
    expect([listActs(crew), staging.update!(0.1)]).toEqual([[], true]);
    addGameEvents(SESSION, [buildGoblinRoll(3, "damage")]);
    expect(playOut()).toEqual([null]);
    expect(listActs(crew)).toEqual(["creature:9 chop", "hero:1 hurt"]);
    expect(floated).toEqual([["Влучання −5"]]);
    expect(crew.release).toHaveBeenCalled();
    staging.dispose();
  });

  it("не дочекавшись, удар грає сам, а пізня шкода додає лише число", () => {
    setConnectionStatus(SESSION, "live");
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut, crew, playSound } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(2, "attack")]);
    clock.mockReturnValue(7100);
    playOut();
    const [sounds, blows] = [playSound.mock.calls.length, crew.strike.mock.calls.length];
    addGameEvents(SESSION, [buildGoblinRoll(3, "damage")]);
    playOut();
    expect(listActs(crew)).toEqual(["creature:9 chop", "hero:1 hurt"]);
    expect(floated).toEqual([["Влучання"], ["−5"]]);
    expect(playSound).toHaveBeenCalledTimes(sounds);
    expect(crew.strike).toHaveBeenCalledTimes(blows);
    staging.dispose();
  });

  it("промах шкоди не чекає", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut } = openScene();
    const attack = buildGoblinRoll(1, "attack");
    addGameEvents(SESSION, [{ ...attack, heroTarget: { ...attack.heroTarget!, isHit: false } }]);
    expect(playOut()).toEqual([null]);
    expect(floated).toEqual([["Промах"]]);
    staging.dispose();
  });

  it("Щит, кинутий між ударом і шкодою, удар не роздвоює", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut, crew } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(6, "attack"), buildCast(7, "Shield"), buildGoblinRoll(8, "damage")]);
    expect(playOut()).toEqual([null, "shield"]);
    expect(listActs(crew)).toEqual(["creature:9 chop", "hero:1 hurt", "hero:1 cast"]);
    expect(crew.release).toHaveBeenCalled();
    expect(staging.update!(0.1)).toBe(false);
    staging.dispose();
  });

  it.each([["кара до шкоди зброї", [false, true]], ["кара після шкоди зброї", [true, false]]])("%s грає свої чари, а замах лишається один", (_, order) => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut, crew } = openScene();
    const rolls = order.map((isWeapon, index) => (isWeapon ? buildGoblinRoll(22 + index, "damage") : buildSmite(22 + index)));
    addGameEvents(SESSION, [buildGoblinRoll(20, "attack"), ...rolls]);
    expect(playOut()).toEqual([null, "searing-smite"]);
    expect(crew.act.mock.calls.map(([key, act]) => `${key} ${act}`)).toEqual(["creature:9 chop", "hero:1 hurt", "hero:1 hurt"]);
    staging.dispose();
  });

  it("скасування вже після появи числа прибирає слід і звук саме того кидка й не відпускає цілі вдруге", () => {
    setConnectionStatus(SESSION, "live");
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut, crew, cancelEffect, cancelSound } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(9, "attack")]);
    addGameEvents(SESSION, [buildCast(10, "Shield")]);
    clock.mockReturnValue(7100);
    playOut();
    expect(cancelEffect).not.toHaveBeenCalled();
    const releases = crew.release.mock.calls.length;
    addGameEvents(SESSION, [{ ...buildCast(11, ""), roll: EMPTY_GAME_ROLL, cancelsSeq: 9 } as GameRollEventView]);
    expect(cancelEffect).toHaveBeenCalledTimes(1);
    expect(cancelSound).toHaveBeenCalled();
    expect(crew.release).toHaveBeenCalledTimes(releases);
    addGameEvents(SESSION, [{ ...buildCast(12, ""), roll: EMPTY_GAME_ROLL, cancelsSeq: 9 } as GameRollEventView]);
    expect(cancelEffect).toHaveBeenCalledTimes(1);
    staging.dispose();
  });
});

describe("світ закрито майстернею", () => {
  it("удар під паузою чути, стану він не тримає, а після неї його не показують", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut, crew, playSound } = openScene();
    const release = holdWorld("майстерня");
    addGameEvents(SESSION, [buildGoblinRoll(30, "attack"), buildGoblinRoll(31, "damage")]);
    expect(playSound).toHaveBeenCalledTimes(1);
    expect(crew.hold).not.toHaveBeenCalled();
    release();
    expect(playOut()).toEqual([]);
    expect(crew.act).not.toHaveBeenCalled();
    addGameEvents(SESSION, [buildCast(32, "Shield")]);
    expect(playOut()).toEqual(["shield"]);
    staging.dispose();
  });

  it("показ і черга, які застала пауза, минають разом із нею, і цілі відпущено одразу", () => {
    setConnectionStatus(SESSION, "live");
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut, crew, play, cancelEffect } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(33, "attack"), buildCast(34, "Shield")]);
    clock.mockReturnValue(7100);
    staging.update!(0.1);
    staging.update!(0.05);
    const release = holdWorld("майстерня");
    expect(cancelEffect).toHaveBeenCalledTimes(1);
    expect(crew.release).toHaveBeenCalledTimes(crew.hold.mock.calls.length);
    release();
    playOut();
    expect(play).toHaveBeenCalledTimes(1);
    staging.dispose();
  });

  it("закритий показ паузи більше не слухає", () => {
    const before = watching.count;
    const { staging } = openScene();
    expect(watching.count).toBe(before + 1);
    staging.dispose();
    expect(watching.count).toBe(before);
  });

  it("гурт подій після обриву звʼязку не гримить усім гуртом", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playSound } = openScene();
    const release = holdWorld("майстерня");
    addGameEvents(SESSION, Array.from({ length: 7 }, (_, index) => buildCast(40 + index, "Shield")));
    expect(playSound).not.toHaveBeenCalled();
    release();
    staging.dispose();
  });
});

describe("поки ефекти ще їдуть", () => {
  const strike = (kind: "attack" | "damage", isWithoutCue = false) => {
    const event = buildGoblinRoll(20, kind);
    return isWithoutCue ? event : { ...event, roll: { ...event.roll, worldCue: buildCast(20, "").roll!.worldCue } } as unknown as GameRollEventView;
  };

  it("подія без показу в світі їх не чекає", () => {
    setConnectionStatus(SESSION, "live");
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut, crew } = openScene(() => false);
    addGameEvents(SESSION, [strike("attack", true)]);
    clock.mockReturnValue(7100);
    playOut();
    expect(crew.act.mock.calls.map(([key]) => key)).toContain("hero:1");
    staging.dispose();
  });

  it("подія з показом чекає готовності й тоді починається", () => {
    setConnectionStatus(SESSION, "live");
    let isReady = false;
    const { staging, playOut, crew } = openScene(() => isReady);
    addGameEvents(SESSION, [buildCast(21, "Shield")]);
    expect(playOut()).toEqual([]);
    expect([staging.update!(0.1), crew.act.mock.calls.length]).toEqual([true, 0]);
    isReady = true;
    expect(playOut()).toEqual(["shield"]);
    staging.dispose();
  });

  it("довше за три секунди удар і число не стоять", () => {
    setConnectionStatus(SESSION, "live");
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut, crew } = openScene(() => false);
    addGameEvents(SESSION, [strike("damage")]);
    clock.mockReturnValue(3900);
    playOut();
    expect(crew.act).not.toHaveBeenCalled();
    clock.mockReturnValue(4100);
    playOut();
    expect(crew.act.mock.calls.map(([key]) => key)).toEqual(["creature:9", "hero:1"]);
    staging.dispose();
  });

  it("чекаємо раз на вхід: нова подія після межі вже не стоїть", () => {
    setConnectionStatus(SESSION, "live");
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut, play } = openScene(() => false);
    addGameEvents(SESSION, [strike("damage")]);
    clock.mockReturnValue(4100);
    playOut();
    play.mockClear();
    addGameEvents(SESSION, [buildCast(21, "Shield")]);
    expect(playOut()).toEqual(["shield"]);
    staging.dispose();
  });

  it("чекання не робить подію застарілою, а схована вкладка — робить", () => {
    setConnectionStatus(SESSION, "live");
    let isReady = false;
    const clock = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { staging, playOut } = openScene(() => isReady);
    addGameEvents(SESSION, [buildCast(21, "Shield")]);
    clock.mockReturnValue(3500);
    expect(playOut()).toEqual([]);
    isReady = true;
    clock.mockReturnValue(14_000);
    expect(playOut()).toEqual(["shield"]);
    addGameEvents(SESSION, [buildCast(22, "Light")]);
    clock.mockReturnValue(27_000);
    expect(playOut()).toEqual(["shield"]);
    staging.dispose();
  });
});
