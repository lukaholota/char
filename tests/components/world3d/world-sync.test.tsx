// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readWorldSnapshot } from "@/components/games/world-client";
import { WorldSync, type WorldOrder } from "@/components/games/world3d/session/world-sync";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";

const DOCUMENT = { nodes: [] } as unknown as WorldDocument;
const buildSnapshot = (geometryKey: string, document?: WorldDocument) => ({ geometryKey, document }) as unknown as WorldSnapshot;
type Pending = { url: string; init: RequestInit; reply(body: unknown, status?: number): Promise<void>; fail(): Promise<void> };
const flush = () => vi.advanceTimersByTimeAsync(0);

let requests: Pending[] = [];
let sync: WorldSync;
const told = { onSnapshot: vi.fn(), onTrouble: vi.fn(), onClosed: vi.fn() };
const setVisible = (state: "visible" | "hidden") => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => {
  vi.useFakeTimers();
  requests = [];
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => new Promise((resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new DOMException("off", "AbortError")));
    requests.push({ url, init, reply: (body, status = 200) => (resolve(Response.json(body, { status })), flush()), fail: () => (reject(new TypeError("network")), flush()) });
  })));
  Object.values(told).forEach((tell) => tell.mockReset());
  sync = new WorldSync({ ref: { sessionId: 1, sceneId: 2 }, first: buildSnapshot("a", DOCUMENT), ...told });
});
afterEach(() => {
  sync.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("звірка світу з сервером", () => {
  it("десять сигналів поспіль — два читання: одне в роботі й одне після нього", async () => {
    for (let times = 0; times < 10; times += 1) void sync.refresh();
    expect(requests).toHaveLength(1);
    await requests[0].reply(buildSnapshot("a"));
    expect(requests).toHaveLength(2);
    await requests[1].reply(buildSnapshot("b", { ...DOCUMENT }));
    expect(requests).toHaveLength(2);
    expect(told.onSnapshot).toHaveBeenCalledTimes(2);
  });

  it("незмінну геометрію не пересилає, а документ лишає попередній", async () => {
    void sync.refresh();
    expect(requests[0].url).toBe("/api/game-sessions/1/scenes/2/world?geometry=a");
    await requests[0].reply(buildSnapshot("a"));
    expect(told.onSnapshot).toHaveBeenLastCalledWith(expect.anything(), DOCUMENT);
  });

  it("обрив: каже про нього, повторює дедалі рідше і мовчить, щойно звʼязок повернувся", async () => {
    void sync.refresh();
    for (const pause of [2000, 4000, 8000, 16_000, 30_000, 30_000]) {
      const before = requests.length;
      await requests.at(-1)!.fail();
      expect(told.onTrouble).toHaveBeenLastCalledWith(expect.stringContaining("Звʼязок перервався"));
      await vi.advanceTimersByTimeAsync(pause - 1);
      expect(requests).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(requests).toHaveLength(before + 1);
    }
    await requests.at(-1)!.reply(buildSnapshot("a"));
    expect(told.onTrouble).toHaveBeenLastCalledWith(null);
  });

  it("забагато читань: мовчки чекає й дочитує", async () => {
    void sync.refresh();
    await requests[0].reply({ error: "too_many" }, 429);
    void sync.refresh();
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    await requests[1].reply(buildSnapshot("b", DOCUMENT));
    expect(sync.snapshot.geometryKey).toBe("b");
    expect(told.onTrouble.mock.calls.flat()).not.toContainEqual(expect.any(String));
    expect(told.onClosed).not.toHaveBeenCalled();
  });

  it("стіл зайнятий: мовчки дочитує, а після двох повторів каже правду", async () => {
    const entry = readWorldSnapshot({ sessionId: 1, sceneId: 2 }, null, new AbortController().signal);
    await requests[0].reply({ error: "busy" }, 503);
    await vi.advanceTimersByTimeAsync(600);
    await requests[1].reply(buildSnapshot("b", DOCUMENT));
    expect((await entry).geometryKey).toBe("b");

    const refused = expect(readWorldSnapshot({ sessionId: 1, sceneId: 2 }, null, new AbortController().signal)).rejects.toMatchObject({ status: 503, reason: "busy" });
    for (const pause of [600, 1500, 0]) {
      await requests.at(-1)!.reply({ error: "busy" }, 503);
      await vi.advanceTimersByTimeAsync(pause);
    }
    await refused;
    expect(requests).toHaveLength(5);
  });

  it.each([["раз на секунду — жодної відмови", 1000, 0], ["утричі частіше — із чергою, але без обривів", 330, 1]] as const)("вісім вкладок одного акаунта, дія %s", async (_name, pauseMs, minRefused) => {
    const limits = await import("@/server/game-sessions/game-session-limits");
    const userId = 9_000_000 + pauseMs;
    let [revision, refused] = [0, 0];
    vi.stubGlobal("fetch", vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
      if (limits.tryTakeWorldReadSlot(userId)) return Response.json(buildSnapshot(`g${revision}`, DOCUMENT));
      refused += 1;
      return Response.json({ error: "too_many" }, { status: 429 });
    }));
    const tabs = Array.from({ length: 8 }, () => new WorldSync({ ref: { sessionId: 1, sceneId: 2 }, first: buildSnapshot("g0", DOCUMENT), ...told }));
    for (let at = 0; at < 30_000; at += pauseMs) {
      revision += 1;
      tabs.forEach((tab) => void tab.refresh());
      await vi.advanceTimersByTimeAsync(pauseMs);
    }
    await vi.advanceTimersByTimeAsync(20_000);
    tabs.forEach((tab) => tab.stop());
    expect(refused).toBeGreaterThanOrEqual(minRefused);
    if (!minRefused) expect(refused).toBe(0);
    expect(new Set(tabs.map((tab) => tab.snapshot.geometryKey))).toEqual(new Set([`g${revision}`]));
    expect(told.onTrouble.mock.calls.flat()).not.toContainEqual(expect.any(String));
  });

  it("мережа повернулася — читає одразу, не чекаючи завислого запиту", async () => {
    void sync.refresh();
    window.dispatchEvent(new Event("online"));
    await flush();
    expect(requests[0].init.signal?.aborted).toBe(true);
    expect(requests).toHaveLength(2);
    await requests[1].reply(buildSnapshot("b", DOCUMENT));
    expect(told.onSnapshot).toHaveBeenCalledTimes(1);
    expect(told.onTrouble).not.toHaveBeenCalledWith(expect.any(String));
  });

  it("прихована вкладка не опитує сервер, а після пробудження звіряється відразу", async () => {
    setVisible("hidden");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(requests).toHaveLength(0);
    setVisible("visible");
    await flush();
    expect(requests).toHaveLength(1);
  });

  it("сигнал загубився — видима вкладка звіряється сама", async () => {
    await vi.advanceTimersByTimeAsync(45_000);
    expect(requests).toHaveLength(1);
  });

  it.each([[401, "Увійдіть знову"], [403, "Майстер змінив"], [404, "Майстер змінив"]])("відповідь %i закриває світ і зупиняє читання", async (status, text) => {
    void sync.refresh();
    await requests[0].reply({ error: "x" }, status);
    expect(told.onClosed).toHaveBeenCalledWith(expect.stringContaining(text));
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(requests).toHaveLength(1);
  });

  it("3D вимкнено посеред гри — каже саме це, а не що майстер змінив сцену", async () => {
    void sync.refresh();
    await requests[0].reply({ error: "worlds_closed" }, 404);
    expect(told.onClosed).toHaveBeenCalledWith(expect.stringContaining("3D-світи зараз недоступні"));
  });

  it("після виходу зі світу пізня відповідь нікого не турбує", async () => {
    void sync.refresh();
    sync.stop();
    await requests[0].reply(buildSnapshot("b", DOCUMENT));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(told.onSnapshot).not.toHaveBeenCalled();
    expect(told.onTrouble).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
  });
});

describe("наказ світові", () => {
  const order = { type: "end-turn" } as unknown as WorldOrder;
  const readCommandId = ({ init }: Pending) => (JSON.parse(String(init.body)) as { commandId: string }).commandId;

  it("відповідь загубилася — повторює з тим самим commandId", async () => {
    const reply = sync.order(order);
    await requests[0].fail();
    await vi.advanceTimersByTimeAsync(600);
    expect(readCommandId(requests[1])).toBe(readCommandId(requests[0]));
    await requests[1].reply({ ok: true });
    expect(await reply).toEqual({ ok: true });
  });

  it("звʼязку немає зовсім — null і пояснення, а не виняток", async () => {
    const reply = sync.order(order);
    for (const pause of [600, 1500, 0]) {
      await requests.at(-1)!.fail();
      await vi.advanceTimersByTimeAsync(pause);
    }
    expect(await reply).toBeNull();
    expect(told.onTrouble).toHaveBeenLastCalledWith(expect.stringContaining("Дію не надіслано"));
    expect(requests).toHaveLength(3);
  });

  it("стіл зайнятий — це не обрив, а повтор того самого наказу несе той самий commandId", async () => {
    const giveUp = async (sent: Promise<unknown>) => {
      for (const pause of [600, 1500, 0]) {
        await requests.at(-1)!.reply({ error: "busy" }, 503);
        await vi.advanceTimersByTimeAsync(pause);
      }
      return sent;
    };
    expect(await giveUp(sync.order(order))).toBeNull();
    expect(sync.isTableBusy).toBe(true);
    expect(told.onTrouble).not.toHaveBeenCalledWith(expect.any(String));
    const again = sync.order(order);
    expect(readCommandId(requests[3])).toBe(readCommandId(requests[0]));
    await requests[3].reply({ ok: true });
    expect(await again).toEqual({ ok: true });
    expect(sync.isTableBusy).toBe(false);
    void sync.order(order);
    expect(readCommandId(requests[4])).not.toBe(readCommandId(requests[0]));
  });

  it("відмову сервера не повторює", async () => {
    const reply = sync.order(order);
    await requests[0].reply({ error: "bad" }, 400);
    expect(await reply).toBeNull();
    expect(requests).toHaveLength(1);
  });
});
