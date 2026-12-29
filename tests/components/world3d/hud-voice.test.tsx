// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HudVoice } from "@/components/games/world3d/HudVoice";
import { createWorldHudStore, type PlanCard } from "@/components/games/world3d/session/world-hud-store";
import type { WorldActorView } from "@/rules/world3d/protocol";
import type { WorldThing } from "@/rules/world3d/things";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useGameSessionLiveStore, type GameConnectionStatus } from "@/lib/components/game/game-session-live-store";

vi.mock("@/components/games/world3d/actors/people", () => ({ listWorldPeople: () => new Map([["hero:1", { name: "Каель" }], ["creature:2", { name: "Вовк" }]]) }));

const actor = (key: string, at: [number, number, number]) => ({ key, at }) as WorldActorView;
const plan: PlanCard = { costMm: 7620, leftMm: 9144, riseMm: 1524, heightMm: null, slowdowns: [], isBeyond: false, canStop: true, turns: 1 };
const door = { key: "d", name: "Двері", state: "closed" } as WorldThing;

function openVoice() {
  const hud = createWorldHudStore();
  hud.setState({ phase: "ready", actors: [actor("hero:1", [0, 0, 0]), actor("creature:2", [5000, 0, 0])] });
  const buildView = (creatures: unknown[]) => ({ myUserId: 1, creatures }) as unknown as GameSessionView;
  const { rerender } = render(<HudVoice view={buildView([{ id: 2, label: "Вовк", imageUrl: null }])} hud={hud} />);
  const loseCreatures = () => act(() => { rerender(<HudVoice view={buildView([])} hud={hud} />); });
  const hear = (change: Parameters<typeof hud.setState>[0]) => {
    act(() => { hud.setState(change); vi.advanceTimersByTime(600); });
    return screen.getAllByRole("status")[0].textContent;
  };
  return { hud, hear, loseCreatures };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("називає вибір, шлях і те, хто куди дійшов", () => {
  const { hear } = openVoice();
  expect(hear({ selectedKey: "hero:1" })).toBe("Вибрано: Каель");
  expect(hear({ plan })).toBe("Шлях 25 фт, підйом 5 фт, лишиться 5 фт");
  expect(hear({ plan: { ...plan, slowdowns: [{ reason: "swim", factor: 3 }] } })).toBe("Шлях 25 фт, підйом 5 фт, плавання — утричі дорожче, лишиться 5 фт");
  expect(hear({ plan: null, actors: [actor("hero:1", [3000, 0, 0]), actor("creature:2", [5000, 0, 0])] })).toBe("Перемістилися: Каель");
  expect(hear({ actors: [actor("hero:1", [3000, 0, 0])] })).toBe("Зникли з поля: Вовк");
});

it("каже, що шлях скасовано, що стало з дверима; про хід мовчить, бо його каже смуга бою", () => {
  const { hear } = openVoice();
  hear({ plan });
  expect(hear({ plan: null })).toBe("Шлях прибрано");
  hear({ plan });
  expect(hear({ plan: null, problem: "Туди не пройти" })).not.toContain("Шлях прибрано");
  hear({ problem: null });
  expect(hear({ thing: { thing: door, reach: "near" } })).toBe("Двері: зачинено");
  expect(hear({ thing: { thing: { ...door, state: "open" }, reach: "near" } })).toBe("Двері: відчинено");
  expect(hear({ turn: { key: "creature:2", spentMm: 0, dashes: 0 } })).toBe("");
});

describe("річ, якої гравець уже не бачить, у рядку не лишається", () => {
  const opened = () => {
    const voice = openVoice();
    expect(voice.hear({ thing: { thing: door, reach: "near" } })).toBe("Двері: зачинено");
    return voice;
  };

  it.each([
    ["майстер сховав її", { thing: null }],
    ["її сховано разом зі зміною ходу", { thing: null, turn: { key: "creature:2", spentMm: 0, dashes: 0 } }],
    ["нова публікація прибрала вузол, а поверх змінився", { thing: null, nodes: [], nearby: [] }],
    ["її перейменовано, а стан той самий", { thing: { thing: { ...door, name: "Стулка" }, reach: "near" as const } }],
  ])("%s", (_, change) => {
    expect(opened().hear(change)).toBe("");
  });

  it("на її місці одразу інша — чути лише нову", () => {
    expect(opened().hear({ thing: { thing: { ...door, key: "e", name: "Скриня" }, reach: "near" } })).toBe("Скриня: зачинено");
  });

  it("закритий перелік під курсором забирає назви з собою", () => {
    const { hear } = openVoice();
    hear({ candidates: [{ id: "a", label: "Двері", note: null }], candidateId: null });
    expect(hear({ candidates: null, candidateId: null })).toBe("");
  });

  it("істота зникла з view пізніше, ніж зі сцени", () => {
    const { hear, loseCreatures } = openVoice();
    expect(hear({ actors: [actor("hero:1", [0, 0, 0])] })).toBe("Зникли з поля: Вовк");
    loseCreatures();
    act(() => { vi.advanceTimersByTime(600); });
    expect(screen.getAllByRole("status")[0].textContent).toBe("");
  });

  it("нападника сховано після удару", () => {
    useGameSessionLiveStore.setState({ status: "live", events: [] });
    const { loseCreatures } = openVoice();
    arrive({ ...attack(1, false), source: "FREE", fromCreatureId: 2 } as unknown as GameRollEventView);
    expect(outcome().textContent).toBe("Вовк: Промах — Вовк");
    loseCreatures();
    expect(outcome().textContent).toBe("");
  });
});

it("поки людина веде курсор, мовчить; далі каже лише останній шлях", () => {
  const { hud } = openVoice();
  act(() => { for (const costMm of [1524, 3048, 4572]) { hud.setState({ plan: { ...plan, costMm } }); vi.advanceTimersByTime(100); } });
  expect(screen.getAllByRole("status")[0].textContent).toBe("");
  act(() => { vi.advanceTimersByTime(600); });
  expect(screen.getAllByRole("status")[0].textContent).toContain("Шлях 15 фт");
});

it("перебір того, що під курсором, читає по одному", () => {
  const { hear } = openVoice();
  const candidates = [{ id: "a", label: "Двері", note: null }, { id: "b", label: "Вовк", note: null }];
  expect(hear({ candidates, candidateId: "a" })).toBe("Тут є: Двері, Вовк. Зараз: Двері");
  expect(hear({ candidateId: "b" })).toBe("Вовк");
});

it("не натякає на того, кого немає у view глядача", () => {
  const { hud, hear } = openVoice();
  const { actors } = hud.getState();
  expect(hear({ selectedKey: "creature:9", turn: { key: "creature:9", spentMm: 0, dashes: 0 }, actors: [...actors, actor("creature:9", [0, 0, 0])] })).toBe("");
});

const attack = (seq: number, isHit: boolean, authorUserId = 2) =>
  ({ seq, authorUserId, authorName: "Майстер", persName: "Торвальд", source: "CHARACTER", saves: null, heroTarget: null, target: { kind: "attack", name: "Вовк", isHit, damageDefenses: [] } }) as unknown as GameRollEventView;

const outcome = () => screen.getAllByRole("status")[1];
const arrive = (...arrived: GameRollEventView[]) => act(() => { useGameSessionLiveStore.setState(({ events }) => ({ events: [...events, ...arrived] })); });
const connect = (status: GameConnectionStatus) => act(() => { useGameSessionLiveStore.setState({ status }); });

it("озвучує влучання інших: не власні кидки, а однакові підряд — новим вузлом", () => {
  useGameSessionLiveStore.setState({ status: "live", events: [attack(1, true)] });
  openVoice();
  expect(outcome().textContent).toBe("");
  arrive(attack(2, true, 1));
  expect(outcome().textContent).toBe("");
  arrive(attack(3, false));
  expect(outcome().textContent).toBe("Торвальд: Промах — Вовк");
  const first = outcome().firstChild;
  arrive(attack(4, false));
  expect(outcome().textContent).toBe("Торвальд: Промах — Вовк");
  expect(outcome().firstChild).not.toBe(first);
});

it("історію й пропущене без звʼязку вголос не читає", () => {
  useGameSessionLiveStore.setState({ status: "connecting", events: [] });
  openVoice();
  arrive(attack(1, true), attack(2, true));
  connect("live");
  expect(outcome().textContent).toBe("");
  connect("reconnecting");
  arrive(attack(3, true));
  connect("live");
  expect(outcome().textContent).toBe("");
  arrive(attack(4, false));
  expect(outcome().textContent).toBe("Торвальд: Промах — Вовк");
});

it("нападником називає істоту, що била, а не героя її гравця", () => {
  useGameSessionLiveStore.setState({ status: "live", events: [] });
  openVoice();
  const byCreature = { source: "FREE", persName: "Торвальд", fromCreatureId: 2 };
  arrive({ ...attack(1, false), ...byCreature } as GameRollEventView);
  expect(outcome().textContent).toBe("Вовк: Промах — Вовк");
  arrive({ ...attack(2, false), ...byCreature, target: { kind: "damage", name: "Огр", damage: 5, isDowned: false, damageDefenses: [] } } as unknown as GameRollEventView);
  expect(outcome().textContent).toBe("Вовк: Огр: −5");
  arrive({ ...attack(3, false), ...byCreature, target: null, heroTarget: { kind: "heal", name: "Каель", healing: 4, damageDefenses: [] } } as unknown as GameRollEventView);
  expect(outcome().textContent).toBe("Вовк: Каель: +4 хітів");
  arrive({ ...attack(4, false), ...byCreature, target: null, saves: { rows: [{ name: "Каель", isSaved: true, damage: 0, defenses: [], condition: null }] } } as unknown as GameRollEventView);
  expect(outcome().textContent).toBe("Вовк: Каель — успіх");
});

it("удар істоти, якої глядач не бачить, чути без нападника", () => {
  useGameSessionLiveStore.setState({ status: "live", events: [] });
  openVoice();
  const strike = { ...attack(1, true), source: "FREE", label: "Гоблін: Кинджал", target: null, heroTarget: { kind: "attack", name: "Каель", isHit: true, damageDefenses: [] } } as unknown as GameRollEventView;
  arrive(strike);
  expect(outcome().textContent).toBe("Влучання — Каель");
  arrive({ ...strike, seq: 2, fromCreatureId: 9 });
  expect(outcome().textContent).toBe("Влучання — Каель");
  expect(document.body.textContent).not.toMatch(/Гоблін|Торвальд/);
});
