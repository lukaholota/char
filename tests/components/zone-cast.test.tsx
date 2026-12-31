// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/actions/game-area-spells", () => ({ listAreaSpellsAction: vi.fn(async () => ({ ok: true, value: { ruleset: "RULES_2014", spells: [] } })) }));

import { registerReadyMapBoard, startAreaCast, useAreaCastStore } from "@/lib/components/game/area-cast";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { startBlessTargeting, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { markOpenWorldScene, openRoomRoll } from "@/lib/components/game/open-room-roll";
import { startZoneCast } from "@/lib/components/game/zone-cast";
import { findZoneRoll, noteStandingZones, registerZoneForms } from "@/lib/components/game/zone-orders";
import { toEntitySlug } from "@/lib/slug-utils";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { findGrownSize } from "@/rules/world3d/spells/spatial-profile";

const FORMS = { "Fog Cloud": { ruleset: "RULES_2014", shape: "circle", sizeFeet: 20 }, "Spike Growth": { ruleset: "RULES_2014", shape: "circle", sizeFeet: 20 }, "Wall of Fire": { ruleset: "RULES_2014", shape: "line", sizeFeet: 60 }, Cloudkill: { ruleset: "RULES_2014", shape: "circle", sizeFeet: 20 } } as const;
const findForm = (engName: string, slotLevel: number) => {
  const form = FORMS[engName as keyof typeof FORMS];
  return form ? { ...form, sizeFeet: findGrownSize(toEntitySlug(engName), form.sizeFeet, slotLevel) } : null;
};
const damage = { key: "damage", label: "Шкода", count: 2, sides: 4, bonus: 0, isD20: false };
const spikes: DiceRollContext = { title: "Шипувате зростання", actions: [damage], spell: { engName: "Spike Growth", level: 2, ruleset: "RULES_2014" } };
const fire: DiceRollContext = { title: "Стіна вогню", actions: [damage], targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: "Wall of Fire", level: 4, ruleset: "RULES_2014" } } };

let releases: (() => void)[] = [];
beforeEach(() => {
  useGameSessionStore.setState({ active: { id: 1, name: "Кімната" }, visibilityBySession: {}, targetCreatureBySession: {} });
  resetLiveSession(1);
  useGameSessionLiveStore.setState({ view: { id: 1, myRole: "PLAYER", members: [], creatures: [] } as unknown as GameSessionView });
  releases = [registerReadyMapBoard(1, true), registerZoneForms(findForm)];
  markOpenWorldScene(5);
});
afterEach(() => {
  releases.forEach((release) => release());
  markOpenWorldScene(null);
  useAreaCastStore.setState({ cast: null });
  useMapTargetingStore.setState({ targeting: null });
  resetLiveSession(null);
});

describe("зона з листа", () => {
  it("без кидка одразу просить місце", () => {
    expect(startZoneCast("Fog Cloud", "Туманна хмара [Fog Cloud]")).toBe(true);
    expect(useAreaCastStore.getState().cast).toMatchObject({ sessionId: 1, area: { name: "Туманна хмара", shape: "circle", sizeFeet: 20 }, roll: { actions: [], spell: { engName: "Fog Cloud" } }, isPlaced: false });
  });

  it("знімає незавершений вибір цілі", () => {
    startBlessTargeting("Благословення", 1);
    startZoneCast("Fog Cloud", "Туманна хмара");
    expect(useMapTargetingStore.getState().targeting).toBeNull();
  });

  it("вища комірка розширює туман", () => {
    startZoneCast("Fog Cloud", "Туманна хмара", null, 3);
    expect(useAreaCastStore.getState().cast?.area).toMatchObject({ sizeFeet: 60 });
  });

  it("варіант, якого закляття редакції героя не має, до світу не йде", () => {
    startZoneCast("Fog Cloud", "Туманна хмара", null, 1, "FIRE");
    expect(useAreaCastStore.getState().cast?.roll.spell).not.toHaveProperty("choice");
  });

  it("із шкодою без ряткидка теж: кидок лишається нагадуванню", () => {
    expect(startZoneCast("Spike Growth", "Шипувате зростання", spikes)).toBe(true);
    expect(useAreaCastStore.getState().cast?.roll.actions).toEqual([]);
    expect(findZoneRoll("spike-growth")).toBe(spikes);
  });

  it("не зону, закритий світ і заклинання з ряткидком лишає листу", () => {
    expect(startZoneCast("Fireball", "Вогняна куля")).toBe(false);
    expect(startZoneCast(null, "Своє")).toBe(false);
    expect(startZoneCast("Wall of Fire", "Стіна вогню", fire)).toBe(false);
    markOpenWorldScene(null);
    expect(startZoneCast("Fog Cloud", "Туманна хмара")).toBe(false);
    markOpenWorldScene(5);
    releases[1]();
    expect(startZoneCast("Fog Cloud", "Туманна хмара")).toBe(false);
    expect(useAreaCastStore.getState().cast).toBeNull();
  });
});

describe("чип шкоди зі статблока", () => {
  const cloud: DiceRollContext = { title: "Ліч", subtitle: "Смертоносна хмара · СЛ 20", actions: [damage], isCreatureRoll: true, rollerCreatureId: 9, spell: { engName: "Cloudkill", level: 5, ruleset: "RULES_2014" } };

  it("спершу просить місце зони від тієї самої істоти, а над готовою зоною — ціль", async () => {
    openRoomRoll(cloud);
    await vi.waitFor(() => expect(useAreaCastStore.getState().cast).not.toBeNull());
    expect(useAreaCastStore.getState().cast?.roll).toMatchObject({ title: "Смертоносна хмара", actions: [], isCreatureRoll: true, rollerCreatureId: 9 });
    useAreaCastStore.setState({ cast: null });
    noteStandingZones(["cloudkill"]);
    openRoomRoll(cloud);
    expect(useAreaCastStore.getState().cast).toBeNull();
    noteStandingZones([]);
  });
});

describe("стіна з ряткидком", () => {
  it("наводиться лише у світі: пласка мапа поводиться як досі", async () => {
    expect(await startAreaCast(fire)).toBe(false);
    expect(await startAreaCast({ ...fire, worldCue: { sceneId: 5, from: null, spell: null, volume: null } })).toBe(true);
    expect(useAreaCastStore.getState().cast?.area).toEqual({ name: "Стіна вогню", shape: "line", sizeFeet: 60 });
  });
});
