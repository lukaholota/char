// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { createLookStore, type LookStore } from "@/components/games/world3d/workshop/look-store";
import type { CharacterLook, LookChange } from "@/server/db/character-appearance";

/// Вкладка, відкрита до оновлення: її розбір рецепта не знає поля head і мовчки його відкидає.
vi.mock("@/rules/world3d/parse-appearance", async (load) => {
  const now = await load<typeof import("@/rules/world3d/parse-appearance")>();
  return { ...now, parseHeroAppearance: (raw: unknown) => dropHead(now.parseHeroAppearance(raw)) };
});
function dropHead(look: HeroRecipe | null) {
  if (!look) return null;
  const { head: _, ...known } = look;
  return known;
}

const PERS = 7;
const CHOSEN: HeroRecipe = { ...DEFAULT_APPEARANCE, head: "human", body: { ...DEFAULT_APPEARANCE.body, species: "halfOrc" } };
const kept = new Map<string, string>();
let server: CharacterLook;
let sent: LookChange[] = [];
let opened: LookStore;
const respond = async (_: string, init?: RequestInit) => {
  if (init?.method === "PUT") {
    const change = JSON.parse(String(init.body)) as LookChange;
    sent.push(change);
    if (change.change === "draft") server = { ...server, draft: change.look, draftRevision: server.draftRevision + 1 };
  }
  return new Response(JSON.stringify(server));
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("fetch", vi.fn(respond));
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) });
  server = { revision: 3, look: CHOSEN, draftRevision: 5, draft: null, model: null, weapons: [], sheet: { seed: PERS, race: "HALF_ORC_2014", className: "FIGHTER_2014", armor: null, weapons: [], hasShield: false } };
  sent = [];
  kept.clear();
  opened = createLookStore("1", PERS);
});
afterEach(() => {
  opened.dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("стара вкладка й вигляд із новим полем", () => {
  it.each([["застосований", null], ["чернетка", CHOSEN]])("%s: відкрити, глянути й закрити — нічого не зберігає", async (_, draft) => {
    server = { ...server, draft };
    await opened.load();
    window.dispatchEvent(new Event("online"));
    opened.endStroke();
    await vi.advanceTimersByTimeAsync(5000);
    opened.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toEqual([]);
  });
  it("зміна зросту не чіпає обраної голови", async () => {
    await opened.load();
    const { now } = opened.getState().history;
    opened.change({ ...now, body: { ...now.body, heightCm: 190 } });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toMatchObject([{ change: "draft", look: { head: "human", body: { heightCm: 190 } } }]);
  });
  it.fails("незбережене з нової вкладки не досилає без голови", async () => {
    kept.set(`hero-look:unsaved:1:${PERS}`, JSON.stringify({ draftRevision: server.draftRevision, look: CHOSEN }));
    await opened.load();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent).toMatchObject([{ change: "draft", look: { head: "human" } }]);
  });
});
