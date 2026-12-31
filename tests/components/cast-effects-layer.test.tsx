// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
});

import { CastEffectsLayer } from "@/components/games/cast-effects/CastEffectsLayer";
import type { PlacedToken } from "@/components/games/MapTokenSlot";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";

const view = { id: 1, viewedSceneId: 7, members: [{ persId: 5, heroId: 1, persName: "Соломія", userId: 9 }], creatures: [{ id: 3, ruleset: "RULES_2014" }] } as unknown as GameSessionView;
const HERO = { key: "hero-1", persId: 5, creatureId: null, screenPx: 40, position: { x: 0.2, y: 0.5 } } as unknown as PlacedToken;
const GOBLIN = { key: "creature-3", persId: null, creatureId: 3, screenPx: 40, position: { x: 0.7, y: 0.5 } } as unknown as PlacedToken;
const RECT = { left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, x: 0, y: 0 } as DOMRect;

const GRADIENT = { addColorStop: () => undefined };
const MUTE_CONTEXT = new Proxy({} as Record<string, unknown>, {
  get: (own, key: string) => own[key] ?? (() => ({ ...GRADIENT, a: 40, b: 0, c: 0, d: 40, data: new Uint8ClampedArray(256 * 256 * 4) })),
}) as never;

let frames: FrameRequestCallback[] = [], now = 1000;
const listCanvases = () => document.querySelectorAll("canvas").length;
const runFrame = (ms: number) => act(() => {
  now += ms;
  const due = frames;
  frames = [];
  due.forEach((draw) => draw(now));
});

function buildCast(seq: number, more: object = {}): GameRollEventView {
  return {
    seq, source: "CHARACTER", authorUserId: 9, persName: "Соломія", createdAt: new Date(1_800_000_000_000 + seq * 1000).toISOString(),
    roll: { d20Mode: null, groups: [{ sides: 4, values: [2, 3] }], damageType: "FORCE", worldCue: { sceneId: 7, spell: "Magic Missile", ruleset: "RULES_2014", isSpell: true } },
    target: { creatureId: 3, kind: "damage", isHit: true, damageDefenses: [] }, ...more,
  } as unknown as GameRollEventView;
}

function openLayer(tokens: PlacedToken[], history: GameRollEventView[] = []) {
  const board = document.createElement("div"), viewport = document.createElement("div");
  for (const element of [board, viewport]) Object.assign(element, { getBoundingClientRect: () => RECT });
  Object.defineProperties(board, { offsetWidth: { value: 800 }, offsetHeight: { value: 400 } });
  useGameSessionLiveStore.setState({ events: history, liveFromSeq: history.at(-1)?.seq ?? 0 });
  render(<CastEffectsLayer view={view} aspect={2} columns={20} plainTokenPx={40} tokens={tokens} boardRef={{ current: board }} viewportRef={{ current: viewport }} toShare={({ clientX, clientY }) => ({ x: clientX / 800, y: clientY / 400 })} />);
}
const receive = (...events: GameRollEventView[]) => act(() => useGameSessionLiveStore.setState((state) => ({ events: [...state.events, ...events] })));
const waitQuietly = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

beforeEach(() => {
  frames = [];
  resetLiveSession(1);
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => frames.push(draw));
  vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => MUTE_CONTEXT);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("анімації заклять на пласкій мапі", () => {
  it("грає нове закляття, а тоді прибирає полотна й спиняє кадри", async () => {
    openLayer([HERO, GOBLIN]);
    receive(buildCast(11));
    await waitFor(() => expect(frames).toHaveLength(1), { timeout: 20_000 });
    runFrame(600);
    expect(listCanvases()).toBeGreaterThan(0);
    runFrame(30_000);
    expect([listCanvases(), frames.length]).toEqual([0, 0]);
  });

  it("не показує нічого, коли глядач не бачить ні заклинача, ні цілі", async () => {
    openLayer([]);
    receive(buildCast(11));
    await waitQuietly();
    expect(frames).toHaveLength(0);
  });

  it("історія кімнати й гурт пропущених подій лишаються в журналі", async () => {
    openLayer([HERO, GOBLIN], [buildCast(10)]);
    receive(...Array.from({ length: 7 }, (_, index) => buildCast(11 + index)));
    await waitQuietly();
    expect(frames).toHaveLength(0);
  });

  it("шкода після атаки тим самим закляттям не грає його вдруге", async () => {
    openLayer([HERO, GOBLIN]);
    receive(buildCast(11, { target: { creatureId: 3, kind: "attack", isHit: true } }));
    await waitFor(() => expect(frames).toHaveLength(1));
    runFrame(30_000);
    receive(buildCast(12));
    await waitQuietly();
    expect(frames).toHaveLength(0);
  });

  it("скасований кидок знімає закляття з мапи", async () => {
    openLayer([HERO, GOBLIN]);
    receive(buildCast(11));
    await waitFor(() => expect(frames).toHaveLength(1));
    runFrame(600);
    expect(listCanvases()).toBeGreaterThan(0);
    receive(buildCast(12, { cancelsSeq: 11, roll: null }));
    runFrame(30);
    expect(listCanvases()).toBe(0);
  });
});
