// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readExploration, saveExploration, WorldRequestError } from "@/components/games/world-client";
import { SeenKeeper } from "@/components/games/world3d/sight/seen-keeper";
import { SeenMap } from "@/components/games/world3d/sight/seen-map";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { listExploredCells, packExplored, type Explored, type ExplorationReply } from "@/rules/world3d/sight/exploration";
import type { WorldSightView } from "@/rules/world3d/sight/sight";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";

/// У Node 25 вбудований localStorage без файлу затуляє сховище jsdom.
vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key), clear: () => items.clear(), get length() { return items.size; } };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), readExploration: vi.fn(), saveExploration: vi.fn() }));
const read = vi.mocked(readExploration);
const save = vi.mocked(saveExploration);

const SIZE: Explored["size"] = [4, 2, 4];
const RESERVE = "world3d:seen:user:7:3";
const pack = (...cells: number[]) => packExplored(SIZE, Uint8Array.from({ length: 32 }, (_, at) => Number(cells.includes(at))), { from: [0, 0, 0], to: [4000, 3000, 4000] });
const buildMap = (...cells: number[]) => {
  const map = new SeenMap(new Vector3(0, 0, 0), new Vector3(4, 3, 4));
  map.merge(pack(...cells));
  return map;
};
const listSeen = (map: SeenMap) => listExploredCells(map.pack());
const openKeeper = (map: SeenMap, { geometry = "g1", viewer = { key: "user:7", isMasterLooking: false } } = {}) => new SeenKeeper({ world: { sessionId: 1, sceneId: 3 }, viewer, geometry, map, wake: vi.fn() });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const confirm = (seen: Explored | null = null): ExplorationReply => ({ ok: true, seen });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  read.mockReset().mockResolvedValue({ seen: null });
  save.mockReset().mockResolvedValue(confirm());
});
afterEach(() => vi.useRealTimers());

describe("памʼять розвіданого", () => {
  it("починає з того, що знає сервер, і додає, а не перезаписує", async () => {
    read.mockResolvedValue({ seen: pack(5, 6) });
    const map = buildMap(1);
    openKeeper(map);
    await pass(0);
    expect(listSeen(map)).toEqual([1, 5, 6]);
    expect(save).not.toHaveBeenCalled();
  });

  it("часті новини зливає в один запис і домальовує те, чого не бачив сам", async () => {
    save.mockResolvedValue(confirm(pack(1, 9)));
    const map = buildMap(1);
    const keeper = openKeeper(map);
    await pass(0);
    keeper.noteNews();
    await pass(3000);
    keeper.noteNews();
    await pass(1900);
    expect(save).not.toHaveBeenCalled();
    await pass(200);
    expect(save).toHaveBeenCalledExactlyOnceWith({ sessionId: 1, sceneId: 3 }, { geometry: "g1", seen: pack(1) });
    expect(listSeen(map)).toEqual([1, 9]);
    await pass(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });

  it("без звʼязку тримає запас у браузері, пробує ще й прибирає його після запису", async () => {
    save.mockRejectedValueOnce(new TypeError("offline"));
    const keeper = openKeeper(buildMap(2));
    keeper.noteNews();
    await pass(5000);
    expect(JSON.parse(localStorage.getItem(RESERVE)!)).toEqual({ geometry: "g1", seen: pack(2) });
    await pass(15_000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(RESERVE)).toBeNull();
  });

  it("запас того самого світу зливає й досилає, іншого — не чіпає", async () => {
    localStorage.setItem(RESERVE, JSON.stringify({ geometry: "g1", seen: pack(3) }));
    const other = buildMap();
    openKeeper(other, { geometry: "g2" });
    await pass(6000);
    expect(listSeen(other)).toEqual([]);
    const map = buildMap();
    openKeeper(map);
    await pass(0);
    expect(listSeen(map)).toEqual([3]);
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.anything(), { geometry: "g1", seen: pack(3) });
  });

  it("застарілий світ чекає нового знімка, а відмову не повторює", async () => {
    save.mockResolvedValueOnce({ ok: false, reason: "stale" });
    const keeper = openKeeper(buildMap(1));
    keeper.noteNews();
    await pass(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    keeper.resume();
    save.mockResolvedValueOnce({ ok: false, reason: "archived" });
    await pass(5000);
    expect(save).toHaveBeenCalledTimes(2);
    keeper.noteNews();
    await pass(60_000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("закритий доступ не довбає, а виходячи — досилає останнє", async () => {
    read.mockRejectedValueOnce(new WorldRequestError(403));
    const barred = openKeeper(buildMap(1));
    barred.noteNews();
    await pass(60_000);
    expect(save).not.toHaveBeenCalled();
    localStorage.clear();
    const leaving = openKeeper(buildMap(1));
    await pass(0);
    leaving.noteNews();
    leaving.dispose();
    await pass(0);
    expect(save).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(RESERVE)).toBeNull();
  });

  it("майстер очима героя читає його памʼять і нічого не пише", async () => {
    const keeper = openKeeper(buildMap(), { viewer: { key: "hero:12", isMasterLooking: true } });
    keeper.noteNews();
    await pass(60_000);
    keeper.dispose();
    expect(read).toHaveBeenCalledWith(expect.anything(), 12, expect.anything());
    expect(save).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });
});

it("обхід світу каже про нове рівно раз, а решітка іншого розміру не додається", () => {
  const space = buildWorldSpace(buildMillWorld().nodes, EMPTY_RUNTIME);
  const map = new SeenMap(new Vector3(-10, -3, 2), new Vector3(6, 9, 6));
  map.merge(pack(1));
  expect(listSeen(map)).toEqual([]);
  const scanAll = (sight: Pick<WorldSightView, "findPointSight">) => {
    map.startScan([new Vector3(-7, 1, 5)]);
    let news = 0;
    while (map.isScanning) news += Number(map.scan(space, sight as WorldSightView));
    return news;
  };
  expect(scanAll({ findPointSight: () => "hidden" })).toBe(0);
  expect(scanAll({ findPointSight: () => "bright" })).toBe(1);
  expect(listSeen(map).length).toBeGreaterThan(36);
  expect(scanAll({ findPointSight: () => "bright" })).toBe(0);
});
