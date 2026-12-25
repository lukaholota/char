// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { openStaging } from "@/components/games/world3d/staging/open-staging";
import { addGameEvents, resetLiveSession, setConnectionStatus } from "@/lib/components/game/game-session-live-store";
import { EMPTY_GAME_ROLL } from "@/rules/game-roll";
import type { GameRollEventView } from "@/server/db/game-roll-events";

vi.mock("@/components/games/world3d/staging/float-text", () => ({ FloatText: class { show() {} update = () => false; clear() {} } }));

const SESSION = 7;
const hero = { key: "hero:1", spot: new Vector3(), radius: 0.4, figure: { height: 1.7 }, person: { isDown: false, persId: 11 }, walk: null };
const goblin = { key: "creature:9", spot: new Vector3(1.5, 0, 0), radius: 0.4, figure: { height: 1 }, person: { isDown: false, creatureId: 9 }, walk: null };
const view = { creatures: [{ id: 9, ruleset: "RULES_2014" }], combat: null, members: [{ role: "PLAYER", persId: 11, persName: "Каель", userId: 3, heroId: 1 }] };

const buildCast = (seq: number, spell: string) =>
  ({ seq, authorUserId: 3, persName: "Каель", source: "CHARACTER", label: spell, roll: { ...EMPTY_GAME_ROLL, worldCue: { sceneId: 1, from: null, spell, volume: null, ruleset: "RULES_2014" } }, total: 0, kind: null, target: null, saves: null, heroTarget: null }) as unknown as GameRollEventView;

const buildGoblinRoll = (seq: number, kind: "attack" | "damage") =>
  ({ ...buildCast(seq, ""), authorUserId: 1, source: "CREATURE", fromCreatureId: 9, roll: { ...EMPTY_GAME_ROLL, total: 5 }, heroTarget: { persId: 11, name: "Каель", kind, isHit: true, damage: kind === "damage" ? 5 : null } }) as unknown as GameRollEventView;

function openScene() {
  const [cancelEffect, cancelSound] = [vi.fn(), vi.fn()];
  const play = vi.fn((_: { spell: string | null }) => ({ impact: 0.1, end: 7, cancel: cancelEffect }));
  const crew = { act: vi.fn((_key: string, _act: string) => 0), hold: vi.fn(), release: vi.fn(), list: () => [hero, goblin], find: (key: string | null) => [hero, goblin].find((actor) => actor.key === key) ?? null };
  const staging = openStaging({ world: { sceneId: 1 }, crew, effects: { play }, sound: { play: () => cancelSound }, readView: () => view, wake: vi.fn(), overlay: document.createElement("div") } as unknown as WorldContext);
  const playOut = () => {
    for (let step = 0; step < 200; step += 1) staging.update!(0.1);
    return play.mock.calls.map(([cue]) => cue.spell);
  };
  return { staging, playOut, crew, cancelEffect, cancelSound };
}

beforeEach(() => resetLiveSession(SESSION));
afterEach(() => resetLiveSession(null));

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

  it("Щит між ударом і шкодою показано на своєму місці, а шкода лишається завершенням того самого удару", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut, crew } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(6, "attack"), buildCast(7, "Shield"), buildGoblinRoll(8, "damage")]);
    expect(playOut()).toEqual([null, "shield"]);
    expect(crew.act.mock.calls.map(([key, act]) => `${key} ${act}`)).toEqual(["creature:9 chop", "hero:1 hurt", "hero:1 cast", "hero:1 hurt"]);
    expect(crew.release).toHaveBeenCalledTimes(crew.hold.mock.calls.length);
    expect(staging.update!(0.1)).toBe(false);
    staging.dispose();
  });

  it("скасування вже після появи числа прибирає слід і звук саме того кидка й не відпускає цілі вдруге", () => {
    setConnectionStatus(SESSION, "live");
    const { staging, playOut, crew, cancelEffect, cancelSound } = openScene();
    addGameEvents(SESSION, [buildGoblinRoll(9, "attack")]);
    addGameEvents(SESSION, [buildCast(10, "Shield")]);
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
