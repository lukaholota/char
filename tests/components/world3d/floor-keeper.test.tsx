// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PictureSource } from "@/components/games/world3d/draw-underlay";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { openFloor } from "@/components/games/world3d/sight/floor-keeper";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";

const FULL = "https://media.test/map.webp";
const UNDERLAY = { size: [20_000, 12_000], center: [0, 0], y: 0, shownTo: "seen" };
const NO_LIGHT = { brightFeet: 0, dimFeet: 0 };
const member = (heroId: number, userId: number) => ({ heroId, userId, persId: heroId, light: NO_LIGHT, conditions: { conditions: [] } });
const actor = (heroId: number, x = 0) => ({ key: `hero:${heroId}`, at: [x, 0, 0] });

let tiles: { id: string; hash: string }[];
let failure: number | null;
const asked = () => fetched.mock.calls.map(([url]) => url);
const fetched = vi.fn(async (url: string) => {
  if (failure) return { ok: false, status: failure };
  return url.includes("/underlay?") ? { ok: true, json: async () => ({ frame: [1024, 614], tiles }) } : { ok: true, blob: async () => new Blob() };
});
const drawn = { drawImage: vi.fn(), clearRect: vi.fn(), getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, at) => ((at >> 2) % width < width / 2 ? 255 : 0)) }) };

function openKeeper({ role = "PLAYER", shownTo = "seen", quality = "high", url = null as string | null, eyesKey = null as string | null } = {}) {
  const showUnderlay = vi.fn(async (_picture: PictureSource) => {});
  const view = { myUserId: role === "GM" ? 1 : 7, myRole: role, members: [member(5, 7), member(6, 8)], creatures: [] };
  const context = { readView: () => view, world: { sessionId: 1, sceneId: 2 }, stage: { quality, showUnderlay }, navigator: { mode: eyesKey ? "eyes" : "orbit" }, crew: { hiddenKey: eyesKey }, wake: vi.fn() } as unknown as WorldContext;
  const keeper = openFloor(context);
  const show = (x = 0, other = 0) => keeper.showWorld!({ geometryKey: "млин", runtime: {}, actors: [actor(5, x), actor(6, other)], zones: [], underlayUrl: url } as unknown as WorldSnapshot, { nodes: [], settings: { underlay: { ...UNDERLAY, shownTo } } } as unknown as WorldDocument);
  const draw = () => keeper.update!({} as never);
  return { keeper, showUnderlay, show, draw, start: () => { show(); draw(); draw(); } };
}
const settle = () => vi.advanceTimersByTimeAsync(500);

beforeEach(() => {
  vi.useFakeTimers();
  tiles = [{ id: "0-0", hash: "a" }, { id: "1-0", hash: "a" }];
  failure = null;
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("createImageBitmap", async () => ({ close: vi.fn() }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(drawn as never);
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("яка картинка лягає на землю", () => {
  it("картинку просить лише після першого кадру", async () => {
    const { show, draw, showUnderlay } = openKeeper({ shownTo: "all", url: FULL });
    show();
    draw();
    expect(showUnderlay).not.toHaveBeenCalled();
    draw();
    expect(showUnderlay.mock.calls).toEqual([[FULL]]);
    draw();
    expect(showUnderlay).toHaveBeenCalledTimes(1);
  });

  it("майстер згори бачить цілу й шматків не просить", async () => {
    const { start, showUnderlay } = openKeeper({ role: "GM", url: FULL });
    start();
    await settle();
    expect([showUnderlay.mock.calls, asked()]).toEqual([[[FULL]], []]);
  });

  it("гравець дістає перелік і шматки за своєю стороною, майстер в очах героя — з ?hero=", async () => {
    const player = openKeeper();
    player.start();
    await settle();
    expect(asked()).toEqual(["/api/game-sessions/1/scenes/2/world/underlay?side=2048", "/api/game-sessions/1/scenes/2/world/underlay/0-0?side=2048&v=a", "/api/game-sessions/1/scenes/2/world/underlay/1-0?side=2048&v=a"]);
    expect(player.showUnderlay).toHaveBeenCalledTimes(1);
    const { isInked } = player.showUnderlay.mock.calls[0][0] as { isInked(u: number, v: number): boolean };
    expect([isInked(0.1, 0.5), isInked(0.9, 0.5), isInked(-1, 2)]).toEqual([true, false, true]);
    player.keeper.dispose();
    fetched.mockClear();
    const master = openKeeper({ role: "GM", eyesKey: "hero:6", quality: "light", url: FULL });
    master.start();
    await settle();
    expect(asked()[0]).toBe("/api/game-sessions/1/scenes/2/world/underlay?side=1024&hero=6");
    expect(master.showUnderlay.mock.calls).not.toContainEqual([FULL]);
  });
});

describe("аркуш побаченого", () => {
  it("питає знову, коли герой ступив, везе лише змінені шматки й стирає зниклі; чужий крок без ліхтаря не питає", async () => {
    const { start, show, draw, showUnderlay } = openKeeper();
    start();
    await settle();
    fetched.mockClear();
    show(0, 3000);
    draw();
    await settle();
    expect(asked()).toEqual([]);
    tiles = [{ id: "0-0", hash: "b" }];
    show(1000);
    draw();
    await settle();
    expect(asked()).toEqual([expect.stringContaining("/underlay?side=2048"), expect.stringContaining("/underlay/0-0?side=2048&v=b")]);
    expect(drawn.clearRect).toHaveBeenCalledWith(256, 0, 256, 256);
    expect(showUnderlay).toHaveBeenCalledTimes(2);
  });

  it("ще нічого не бачив — звичайна земля", async () => {
    tiles = [];
    const { start, showUnderlay } = openKeeper();
    start();
    await settle();
    expect(showUnderlay.mock.calls).toEqual([[null]]);
  });

  it("сервер мовчить — звичайна земля, а не ціла картинка, і повтор за 15 с", async () => {
    failure = 503;
    const { start, showUnderlay } = openKeeper({ url: FULL });
    start();
    await settle();
    expect(showUnderlay.mock.calls).toEqual([[null]]);
    failure = null;
    fetched.mockClear();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked()).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked().length).toBe(3);
    expect(showUnderlay.mock.calls.at(-1)![0]).toMatchObject({ image: expect.anything() });
  });

  it("відмову не повторює, а закритий світ більше не питає й не малює", async () => {
    failure = 404;
    const refused = openKeeper();
    refused.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked()).toHaveLength(1);
    failure = null;
    fetched.mockClear();
    const closed = openKeeper();
    closed.start();
    closed.keeper.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(closed.showUnderlay).not.toHaveBeenCalled();
    expect(asked().filter((url) => url.includes("/underlay?"))).toHaveLength(1);
  });
});
