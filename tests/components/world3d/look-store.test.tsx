// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { suggestStart } from "@/rules/world3d/workshop/roll-look";
import type { CharacterLook, LookChange } from "@/server/db/character-appearance";
import { canApplyLook, createLookStore, type LookStore } from "@/components/games/world3d/workshop/look-store";
import { readUnsavedLook, readVariants, writeVariants } from "@/components/games/world3d/workshop/look-shelf";

/// Node має власний localStorage без файла; тестам потрібен звичайний.
const kept = new Map<string, string>();
const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key), clear: () => kept.clear() };

const PERS = 7;
const ME = "1";
const SHEET = { seed: PERS, race: "ELF_2014", className: "RANGER_2014", armor: null, weapons: [], hasShield: false };
const SUGGESTED = suggestStart(SHEET, PERS);
const grow = (heightCm: number): HeroRecipe => ({ ...DEFAULT_APPEARANCE, model: "bard", body: { ...DEFAULT_APPEARANCE.body, heightCm } });
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/// Сервер у памʼяті з тими самими ревізіями, що й справжній.
let server: CharacterLook;
let isOnline = true;
let opened: LookStore[] = [];
const respond = async (_: string, init?: RequestInit) => {
  if (!isOnline) throw new TypeError("offline");
  if (init?.method !== "PUT") return reply(200, server);
  const change = JSON.parse(String(init.body)) as LookChange;
  if ("draftRevision" in change && change.draftRevision !== server.draftRevision) return reply(409, { error: "conflict" });
  if (change.change === "draft") server = { ...server, draft: change.look, draftRevision: server.draftRevision + 1 };
  if (change.change === "apply") server = { ...server, look: server.draft, draft: null, revision: server.revision + 1, draftRevision: server.draftRevision + 1 };
  return reply(200, server);
};
const openStore = async () => {
  const store = createLookStore(ME, PERS);
  opened.push(store);
  await store.load();
  return store;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("fetch", vi.fn(respond));
  vi.stubGlobal("localStorage", storage);
  server = { revision: 1, look: null, draftRevision: 1, draft: null, model: null, weapons: [], sheet: SHEET };
  isOnline = true;
});
afterEach(() => {
  opened.forEach((store) => store.dispose());
  opened = [];
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("чернетка вигляду", () => {
  it("зберігається сама, а поле змінює лише «Застосувати»", async () => {
    const store = await openStore();
    store.change(grow(180), "height");
    store.change(grow(185), "height");
    await vi.advanceTimersByTimeAsync(1000);
    expect(server).toMatchObject({ look: null, draft: { body: { heightCm: 185 } }, draftRevision: 2 });
    expect(store.getState().sync).toBe("saved");
    expect(await store.apply()).toBeNull();
    expect(server.look?.body.heightCm).toBe(185);
    expect(canApplyLook(store.getState())).toBe(false);
  });
  it("застосовує пропозицію, якої ще ніхто не змінював", async () => {
    const store = await openStore();
    expect(canApplyLook(store.getState())).toBe(true);
    expect(await store.apply()).toBeNull();
    expect(server.look?.body.heightCm).toBe(SUGGESTED.body.heightCm);
  });
  it("застосовує останню зміну, навіть якщо збереження ще не почалося", async () => {
    const store = await openStore();
    store.change(grow(150));
    expect(await store.apply()).toBeNull();
    expect(server.look?.body.heightCm).toBe(150);
  });
  it("без мережі лишає роботу на пристрої й дозберігає після повернення", async () => {
    const store = await openStore();
    isOnline = false;
    store.change(grow(190));
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.getState().sync).toBe("local");
    expect(readUnsavedLook(ME, PERS)?.look.body.heightCm).toBe(190);
    expect(await store.apply()).toMatch(/Немає звʼязку/);
    isOnline = true;
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(10);
    expect(server.draft?.body.heightCm).toBe(190);
    expect(readUnsavedLook(ME, PERS)).toBeNull();
  });
  it("незбережене з минулого разу відкривається знову", async () => {
    isOnline = false;
    const first = createLookStore(ME, PERS);
    first.change(grow(199));
    first.dispose();
    isOnline = true;
    const store = await openStore();
    expect(store.getState().history.now.body.heightCm).toBe(199);
  });
  it("закриття до паузи не губить останню зміну", async () => {
    const store = await openStore();
    store.change(grow(177));
    store.dispose();
    await vi.advanceTimersByTimeAsync(10);
    expect(server.draft?.body.heightCm).toBe(177);
  });
});

describe("дві вкладки", () => {
  const collide = async () => {
    const [mine, other] = [await openStore(), await openStore()];
    other.change(grow(200));
    await other.save();
    mine.change(grow(140));
    await vi.advanceTimersByTimeAsync(1000);
    expect(mine.getState().sync).toBe("conflict");
    expect(server.draft?.body.heightCm).toBe(200);
    return mine;
  };
  it("свій вигляд перемагає лише за згодою", async () => {
    const mine = await collide();
    await mine.keepMine();
    expect(server.draft?.body.heightCm).toBe(140);
    expect(mine.getState().sync).toBe("saved");
  });
  it("чужий можна взяти собі", async () => {
    const mine = await collide();
    await mine.takeOther();
    expect(mine.getState().history.now.body.heightCm).toBe(200);
    expect(readUnsavedLook(ME, PERS)).toBeNull();
  });
});

it("чужий персонаж: пояснення замість порожнього екрана", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => reply(404, { error: "bad_character" })));
  expect((await openStore()).getState()).toMatchObject({ stage: "failed", failure: "Персонажа не знайдено." });
});

it("варіанти переживають перезавантаження, а зіпсовані відкидаються", () => {
  writeVariants(ME, PERS, [{ name: "Парадний", savedAt: 1, look: grow(160) }]);
  expect(readVariants(ME, PERS)[0].name).toBe("Парадний");
  localStorage.setItem(`hero-look:variants:${ME}:${PERS}`, JSON.stringify([{ name: "Зламаний", savedAt: 1, look: { version: 2 } }]));
  expect(readVariants(ME, PERS)).toEqual([]);
});

it("на спільному компʼютері інший обліковий запис не бачить ні варіантів, ні незбереженого", async () => {
  isOnline = false;
  createLookStore(ME, PERS).change(grow(199));
  writeVariants(ME, PERS, [{ name: "Парадний", savedAt: 1, look: grow(160) }]);
  expect(readUnsavedLook(ME, PERS)?.look.body.heightCm).toBe(199);
  for (const other of ["2", null]) expect([readUnsavedLook(other, PERS), readVariants(other, PERS)]).toEqual([null, []]);
  expect(writeVariants(null, PERS, [])).toBe(false);
});
